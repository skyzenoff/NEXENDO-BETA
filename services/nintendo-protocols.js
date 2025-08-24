const crypto = require('crypto');
const logger = require('../utils/logger');
const { PACKET_TYPES, ERROR_CODES, MAX_PACKET_SIZE } = require('../config/nintendo');

class NintendoProtocolsService {
    constructor() {
        this.packetHandlers = new Map();
        this.setupPacketHandlers();
    }

    setupPacketHandlers() {
        // Map packet types to their parsing functions
        this.packetHandlers.set(PACKET_TYPES.AUTH_REQUEST, this.parseAuthRequest.bind(this));
        this.packetHandlers.set(PACKET_TYPES.FRIEND_LIST_REQUEST, this.parseFriendListRequest.bind(this));
        this.packetHandlers.set(PACKET_TYPES.MK7_LOBBY_JOIN, this.parseMK7LobbyJoin.bind(this));
        this.packetHandlers.set(PACKET_TYPES.MK7_RACE_DATA, this.parseMK7RaceData.bind(this));
        this.packetHandlers.set(PACKET_TYPES.HEARTBEAT, this.parseHeartbeat.bind(this));
    }

    parsePacket(buffer) {
        try {
            if (buffer.length < 4) {
                logger.warn('Packet too small');
                return null;
            }

            // Nintendo 3DS packet structure:
            // [2 bytes] Magic number (0x3DS0)
            // [1 byte]  Packet type
            // [1 byte]  Flags
            // [4 bytes] Payload length
            // [N bytes] Payload
            // [4 bytes] CRC32

            let offset = 0;

            // Check magic number
            const magic = buffer.readUInt16BE(offset);
            offset += 2;
            
            if (magic !== 0x3D50) { // "3DS0" in hex
                logger.warn('Invalid magic number:', magic.toString(16));
                return null;
            }

            // Read packet type
            const packetType = buffer.readUInt8(offset);
            offset += 1;

            // Read flags
            const flags = buffer.readUInt8(offset);
            offset += 1;

            // Read payload length
            const payloadLength = buffer.readUInt32BE(offset);
            offset += 4;

            if (payloadLength > MAX_PACKET_SIZE || offset + payloadLength + 4 > buffer.length) {
                logger.warn('Invalid payload length:', payloadLength);
                return null;
            }

            // Extract payload
            const payload = buffer.slice(offset, offset + payloadLength);
            offset += payloadLength;

            // Verify CRC
            const expectedCrc = buffer.readUInt32BE(offset);
            const calculatedCrc = this.calculateCRC32(buffer.slice(0, offset));
            
            if (expectedCrc !== calculatedCrc) {
                logger.warn('CRC mismatch');
                return null;
            }

            // Parse packet based on type
            const handler = this.packetHandlers.get(packetType);
            if (!handler) {
                logger.warn('Unknown packet type:', packetType);
                return {
                    type: 'UNKNOWN',
                    packetType: packetType,
                    flags: flags,
                    data: payload,
                    rawData: buffer
                };
            }

            const parsedData = handler(payload);
            
            return {
                type: this.getPacketTypeName(packetType),
                packetType: packetType,
                flags: flags,
                data: parsedData,
                rawData: buffer
            };

        } catch (error) {
            logger.error('Error parsing packet:', error);
            return null;
        }
    }

    parseAuthRequest(payload) {
        try {
            let offset = 0;
            
            // Console ID (16 bytes)
            const consoleId = payload.slice(offset, offset + 16);
            offset += 16;
            
            // Friend Code (8 bytes)
            const friendCode = payload.readBigUInt64BE(offset);
            offset += 8;
            
            // Local Friend Code Seed (8 bytes)
            const localFriendCodeSeed = payload.readBigUInt64BE(offset);
            offset += 8;
            
            // NNA ID (4 bytes)
            const nnaId = payload.readUInt32BE(offset);
            offset += 4;
            
            // Principal ID (4 bytes)
            const principalId = payload.readUInt32BE(offset);
            offset += 4;
            
            // Game ID (8 bytes)
            const gameId = payload.slice(offset, offset + 8).toString('hex');
            offset += 8;
            
            return {
                consoleId: consoleId.toString('hex'),
                friendCode: friendCode.toString(),
                localFriendCodeSeed: localFriendCodeSeed.toString(),
                nnaId: nnaId,
                principalId: principalId,
                gameId: gameId
            };
        } catch (error) {
            logger.error('Error parsing auth request:', error);
            return {};
        }
    }

    parseFriendListRequest(payload) {
        try {
            let offset = 0;
            
            // Session token (32 bytes)
            const sessionToken = payload.slice(offset, offset + 32).toString('hex');
            offset += 32;
            
            // Request flags (1 byte)
            const requestFlags = payload.readUInt8(offset);
            
            return {
                sessionToken: sessionToken,
                includeOnlineStatus: (requestFlags & 0x01) !== 0,
                includeGameInfo: (requestFlags & 0x02) !== 0
            };
        } catch (error) {
            logger.error('Error parsing friend list request:', error);
            return {};
        }
    }

    parseMK7LobbyJoin(payload) {
        try {
            let offset = 0;
            
            // Session token (32 bytes)
            const sessionToken = payload.slice(offset, offset + 32).toString('hex');
            offset += 32;
            
            // Lobby ID (8 bytes, optional)
            const lobbyId = payload.readBigUInt64BE(offset);
            offset += 8;
            
            // Track ID (2 bytes)
            const trackId = payload.readUInt16BE(offset);
            offset += 2;
            
            // Game mode (1 byte)
            const gameMode = payload.readUInt8(offset);
            offset += 1;
            
            // Max players (1 byte)
            const maxPlayers = payload.readUInt8(offset);
            offset += 1;
            
            // Character (1 byte)
            const character = payload.readUInt8(offset);
            offset += 1;
            
            // Kart (1 byte)
            const kart = payload.readUInt8(offset);
            
            return {
                sessionToken: sessionToken,
                lobbyId: lobbyId !== 0n ? lobbyId.toString() : null,
                trackId: trackId,
                gameMode: gameMode,
                maxPlayers: maxPlayers,
                character: character,
                kart: kart
            };
        } catch (error) {
            logger.error('Error parsing MK7 lobby join:', error);
            return {};
        }
    }

    parseMK7RaceData(payload) {
        try {
            let offset = 0;
            
            // Session token (32 bytes)
            const sessionToken = payload.slice(offset, offset + 32).toString('hex');
            offset += 32;
            
            // Position data (12 bytes: x, y, z as floats)
            const x = payload.readFloatBE(offset);
            offset += 4;
            const y = payload.readFloatBE(offset);
            offset += 4;
            const z = payload.readFloatBE(offset);
            offset += 4;
            
            // Velocity data (12 bytes: vx, vy, vz as floats)
            const vx = payload.readFloatBE(offset);
            offset += 4;
            const vy = payload.readFloatBE(offset);
            offset += 4;
            const vz = payload.readFloatBE(offset);
            offset += 4;
            
            // Current lap (1 byte)
            const currentLap = payload.readUInt8(offset);
            offset += 1;
            
            // Race position (1 byte)
            const racePosition = payload.readUInt8(offset);
            offset += 1;
            
            // Lap time (4 bytes)
            const lapTime = payload.readUInt32BE(offset);
            offset += 4;
            
            // Item (1 byte)
            const item = payload.readUInt8(offset);
            offset += 1;
            
            // Flags (1 byte)
            const flags = payload.readUInt8(offset);
            
            return {
                sessionToken: sessionToken,
                position: { x, y, z },
                velocity: { x: vx, y: vy, z: vz },
                currentLap: currentLap,
                racePosition: racePosition,
                lapTime: lapTime,
                item: item,
                finished: (flags & 0x01) !== 0,
                respawning: (flags & 0x02) !== 0
            };
        } catch (error) {
            logger.error('Error parsing MK7 race data:', error);
            return {};
        }
    }

    parseHeartbeat(payload) {
        try {
            let offset = 0;
            
            // Session token (32 bytes)
            const sessionToken = payload.slice(offset, offset + 32).toString('hex');
            offset += 32;
            
            // Timestamp (8 bytes)
            const timestamp = payload.readBigUInt64BE(offset);
            
            return {
                sessionToken: sessionToken,
                timestamp: Number(timestamp)
            };
        } catch (error) {
            logger.error('Error parsing heartbeat:', error);
            return {};
        }
    }

    createAuthResponse(authResult) {
        try {
            const buffer = Buffer.alloc(1024);
            let offset = 0;
            
            // Write header
            buffer.writeUInt16BE(0x3D50, offset); // Magic
            offset += 2;
            buffer.writeUInt8(PACKET_TYPES.AUTH_RESPONSE, offset); // Type
            offset += 1;
            buffer.writeUInt8(0x00, offset); // Flags
            offset += 1;
            
            // Payload start
            const payloadStart = offset + 4; // Skip length field for now
            offset = payloadStart;
            
            // Success flag (1 byte)
            buffer.writeUInt8(authResult.success ? 0x01 : 0x00, offset);
            offset += 1;
            
            if (authResult.success) {
                // Session token (32 bytes)
                const sessionTokenBuffer = Buffer.from(authResult.sessionToken, 'hex');
                sessionTokenBuffer.copy(buffer, offset);
                offset += 32;
                
                // User ID (4 bytes)
                buffer.writeUInt32BE(authResult.userId, offset);
                offset += 4;
                
                // Friend code (8 bytes)
                buffer.writeBigUInt64BE(BigInt(authResult.friendCode), offset);
                offset += 8;
            } else {
                // Error code (2 bytes)
                const errorCode = this.getErrorCode(authResult.error);
                buffer.writeUInt16BE(errorCode, offset);
                offset += 2;
            }
            
            // Write payload length
            const payloadLength = offset - payloadStart;
            buffer.writeUInt32BE(payloadLength, payloadStart - 4);
            
            // Calculate and write CRC
            const crc = this.calculateCRC32(buffer.slice(0, offset));
            buffer.writeUInt32BE(crc, offset);
            offset += 4;
            
            return buffer.slice(0, offset);
        } catch (error) {
            logger.error('Error creating auth response:', error);
            return this.createErrorPacket(ERROR_CODES.INVALID_PACKET);
        }
    }

    createFriendListResponse(friends) {
        try {
            const buffer = Buffer.alloc(8192); // Large buffer for friend list
            let offset = 0;
            
            // Write header
            buffer.writeUInt16BE(0x3D50, offset);
            offset += 2;
            buffer.writeUInt8(PACKET_TYPES.FRIEND_LIST_RESPONSE, offset);
            offset += 1;
            buffer.writeUInt8(0x00, offset);
            offset += 1;
            
            const payloadStart = offset + 4;
            offset = payloadStart;
            
            // Number of friends (2 bytes)
            buffer.writeUInt16BE(friends.length, offset);
            offset += 2;
            
            // Friend data
            for (const friend of friends) {
                // Friend code (8 bytes)
                buffer.writeBigUInt64BE(BigInt(friend.friend_code), offset);
                offset += 8;
                
                // NNA ID (4 bytes)
                buffer.writeUInt32BE(friend.nna_id || 0, offset);
                offset += 4;
                
                // Status (1 byte: 0=offline, 1=online, 2=away)
                const statusCode = friend.status === 'online' ? 1 : friend.status === 'away' ? 2 : 0;
                buffer.writeUInt8(statusCode, offset);
                offset += 1;
                
                // Last seen (8 bytes timestamp)
                const lastSeen = new Date(friend.last_login).getTime();
                buffer.writeBigUInt64BE(BigInt(lastSeen), offset);
                offset += 8;
            }
            
            // Write payload length and CRC
            const payloadLength = offset - payloadStart;
            buffer.writeUInt32BE(payloadLength, payloadStart - 4);
            
            const crc = this.calculateCRC32(buffer.slice(0, offset));
            buffer.writeUInt32BE(crc, offset);
            offset += 4;
            
            return buffer.slice(0, offset);
        } catch (error) {
            logger.error('Error creating friend list response:', error);
            return this.createErrorPacket(ERROR_CODES.INVALID_PACKET);
        }
    }

    createMK7LobbyResponse(lobbyResult) {
        try {
            const buffer = Buffer.alloc(2048);
            let offset = 0;
            
            // Write header
            buffer.writeUInt16BE(0x3D50, offset);
            offset += 2;
            buffer.writeUInt8(PACKET_TYPES.MK7_LOBBY_RESPONSE, offset);
            offset += 1;
            buffer.writeUInt8(0x00, offset);
            offset += 1;
            
            const payloadStart = offset + 4;
            offset = payloadStart;
            
            // Success flag
            buffer.writeUInt8(lobbyResult.success ? 0x01 : 0x00, offset);
            offset += 1;
            
            if (lobbyResult.success) {
                // Lobby ID (8 bytes)
                buffer.writeBigUInt64BE(BigInt(lobbyResult.lobbyId), offset);
                offset += 8;
                
                // Is host flag (1 byte)
                buffer.writeUInt8(lobbyResult.isHost ? 0x01 : 0x00, offset);
                offset += 1;
                
                // Number of players (1 byte)
                buffer.writeUInt8(lobbyResult.lobby.players.length, offset);
                offset += 1;
                
                // Player data
                for (const player of lobbyResult.lobby.players) {
                    // Friend code (8 bytes)
                    buffer.writeBigUInt64BE(BigInt(player.friendCode), offset);
                    offset += 8;
                    
                    // Character (1 byte)
                    buffer.writeUInt8(player.character, offset);
                    offset += 1;
                    
                    // Kart (1 byte)
                    buffer.writeUInt8(player.kart, offset);
                    offset += 1;
                }
            } else {
                // Error code
                const errorCode = this.getErrorCode(lobbyResult.error);
                buffer.writeUInt16BE(errorCode, offset);
                offset += 2;
            }
            
            const payloadLength = offset - payloadStart;
            buffer.writeUInt32BE(payloadLength, payloadStart - 4);
            
            const crc = this.calculateCRC32(buffer.slice(0, offset));
            buffer.writeUInt32BE(crc, offset);
            offset += 4;
            
            return buffer.slice(0, offset);
        } catch (error) {
            logger.error('Error creating MK7 lobby response:', error);
            return this.createErrorPacket(ERROR_CODES.INVALID_PACKET);
        }
    }

    createErrorPacket(errorCode) {
        try {
            const buffer = Buffer.alloc(16);
            let offset = 0;
            
            buffer.writeUInt16BE(0x3D50, offset);
            offset += 2;
            buffer.writeUInt8(PACKET_TYPES.ERROR, offset);
            offset += 1;
            buffer.writeUInt8(0x00, offset);
            offset += 1;
            buffer.writeUInt32BE(2, offset); // Payload length
            offset += 4;
            buffer.writeUInt16BE(errorCode, offset);
            offset += 2;
            
            const crc = this.calculateCRC32(buffer.slice(0, offset));
            buffer.writeUInt32BE(crc, offset);
            offset += 4;
            
            return buffer.slice(0, offset);
        } catch (error) {
            logger.error('Error creating error packet:', error);
            return Buffer.alloc(0);
        }
    }

    getPacketTypeName(packetType) {
        const typeNames = {
            [PACKET_TYPES.AUTH_REQUEST]: 'AUTH_REQUEST',
            [PACKET_TYPES.AUTH_RESPONSE]: 'AUTH_RESPONSE',
            [PACKET_TYPES.FRIEND_LIST_REQUEST]: 'FRIEND_LIST_REQUEST',
            [PACKET_TYPES.FRIEND_LIST_RESPONSE]: 'FRIEND_LIST_RESPONSE',
            [PACKET_TYPES.MK7_LOBBY_JOIN]: 'MK7_LOBBY_JOIN',
            [PACKET_TYPES.MK7_LOBBY_RESPONSE]: 'MK7_LOBBY_RESPONSE',
            [PACKET_TYPES.MK7_RACE_DATA]: 'MK7_RACE_DATA',
            [PACKET_TYPES.HEARTBEAT]: 'HEARTBEAT',
            [PACKET_TYPES.ERROR]: 'ERROR'
        };
        
        return typeNames[packetType] || 'UNKNOWN';
    }

    getErrorCode(errorMessage) {
        const errorMap = {
            'Invalid authentication data': ERROR_CODES.INVALID_CREDENTIALS,
            'Console is banned': ERROR_CODES.CONSOLE_BANNED,
            'Version mismatch': ERROR_CODES.VERSION_MISMATCH,
            'Server full': ERROR_CODES.SERVER_FULL,
            'Lobby not found': ERROR_CODES.LOBBY_NOT_FOUND,
            'Lobby is full': ERROR_CODES.LOBBY_FULL,
            'Authentication failed': ERROR_CODES.AUTHENTICATION_REQUIRED
        };
        
        return errorMap[errorMessage] || ERROR_CODES.INVALID_PACKET;
    }

    calculateCRC32(buffer) {
        // Simple CRC32 implementation
        const crcTable = [];
        for (let i = 0; i < 256; i++) {
            let crc = i;
            for (let j = 0; j < 8; j++) {
                crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
            }
            crcTable[i] = crc;
        }
        
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < buffer.length; i++) {
            crc = (crc >>> 8) ^ crcTable[(crc ^ buffer[i]) & 0xFF];
        }
        
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }
}

module.exports = new NintendoProtocolsService();
