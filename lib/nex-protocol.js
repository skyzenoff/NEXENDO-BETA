const crypto = require('crypto');

class NEXProtocol {
    constructor(database, logger) {
        this.database = database;
        this.logger = logger;
        this.services = new Map();
        this.sessions = new Map();
        
        // NEX protocol constants
        this.PROTOCOL_VERSION = 1;
        this.PACKET_TYPES = {
            SYN: 0,
            CONNECT: 1,
            DATA: 2,
            DISCONNECT: 3,
            PING: 4
        };
    }

    registerService(name, service) {
        this.services.set(name, service);
        this.logger.info(`NEX service registered: ${name}`);
    }

    async handleMessage(buffer, rinfo) {
        try {
            if (buffer.length < 12) {
                this.logger.warn('Received packet too small');
                return null;
            }

            const packet = this.parsePacket(buffer);
            if (!packet) {
                this.logger.warn('Failed to parse packet');
                return null;
            }

            this.logger.debug(`Handling packet type: ${packet.type}, session: ${packet.sessionId}`);

            switch (packet.type) {
                case this.PACKET_TYPES.SYN:
                    return await this.handleSyn(packet, rinfo);
                case this.PACKET_TYPES.CONNECT:
                    return await this.handleConnect(packet, rinfo);
                case this.PACKET_TYPES.DATA:
                    return await this.handleData(packet, rinfo);
                case this.PACKET_TYPES.DISCONNECT:
                    return await this.handleDisconnect(packet, rinfo);
                case this.PACKET_TYPES.PING:
                    return await this.handlePing(packet, rinfo);
                default:
                    this.logger.warn(`Unknown packet type: ${packet.type}`);
                    return null;
            }
        } catch (error) {
            this.logger.error('Error handling NEX message:', error);
            return null;
        }
    }

    parsePacket(buffer) {
        try {
            const packet = {
                magic: buffer.readUInt16LE(0),
                length: buffer.readUInt16LE(2),
                type: buffer.readUInt8(4),
                flags: buffer.readUInt8(5),
                sessionId: buffer.readUInt16LE(6),
                sequenceId: buffer.readUInt16LE(8),
                connectionSignature: buffer.readUInt16LE(10),
                payload: buffer.slice(12)
            };

            // Validate magic number (NEX uses 0xA1AF)
            if (packet.magic !== 0xA1AF) {
                this.logger.warn(`Invalid magic number: 0x${packet.magic.toString(16)}`);
                return null;
            }

            return packet;
        } catch (error) {
            this.logger.error('Error parsing packet:', error);
            return null;
        }
    }

    async handleSyn(packet, rinfo) {
        this.logger.debug('Handling SYN packet');
        
        // Create new session
        const sessionId = this.generateSessionId();
        const session = {
            id: sessionId,
            address: rinfo.address,
            port: rinfo.port,
            createdAt: Date.now(),
            authenticated: false
        };
        
        this.sessions.set(sessionId, session);
        
        // Send SYN-ACK response
        return this.createPacket(this.PACKET_TYPES.SYN, sessionId, 0, Buffer.alloc(0));
    }

    async handleConnect(packet, rinfo) {
        this.logger.debug(`Handling CONNECT packet for session ${packet.sessionId}`);
        
        const session = this.sessions.get(packet.sessionId);
        if (!session) {
            this.logger.warn(`No session found for ID: ${packet.sessionId}`);
            return null;
        }
        
        // Parse connection request
        if (packet.payload.length >= 4) {
            const protocolVersion = packet.payload.readUInt32LE(0);
            this.logger.debug(`Client protocol version: ${protocolVersion}`);
            
            // Accept connection
            session.authenticated = true;
            session.protocolVersion = protocolVersion;
            
            const response = Buffer.alloc(4);
            response.writeUInt32LE(this.PROTOCOL_VERSION, 0);
            
            return this.createPacket(this.PACKET_TYPES.CONNECT, packet.sessionId, packet.sequenceId + 1, response);
        }
        
        return null;
    }

    async handleData(packet, rinfo) {
        const session = this.sessions.get(packet.sessionId);
        if (!session || !session.authenticated) {
            this.logger.warn(`Unauthenticated data packet from session ${packet.sessionId}`);
            return null;
        }

        if (packet.payload.length < 8) {
            return null;
        }

        try {
            // Parse RMC (Remote Method Call) header
            const protocolId = packet.payload.readUInt8(0);
            const methodId = packet.payload.readUInt32LE(1);
            const callId = packet.payload.readUInt32LE(5);
            const rmcPayload = packet.payload.slice(9);

            this.logger.debug(`RMC call - Protocol: ${protocolId}, Method: ${methodId}, Call: ${callId}`);

            // Route to appropriate service
            let response = null;
            switch (protocolId) {
                case 0x0A: // Account Management
                    if (this.services.has('AccountManagement')) {
                        response = await this.services.get('AccountManagement').handleRMC(methodId, rmcPayload);
                    }
                    break;
                case 0x14: // Friends
                    if (this.services.has('Friends')) {
                        response = await this.services.get('Friends').handleRMC(methodId, rmcPayload);
                    }
                    break;
                case 0x6D: // Mario Kart 7
                    if (this.services.has('MarioKart7')) {
                        response = await this.services.get('MarioKart7').handleRMC(methodId, rmcPayload);
                    }
                    break;
                default:
                    this.logger.warn(`Unknown protocol ID: ${protocolId}`);
                    break;
            }

            if (response) {
                // Create RMC response
                const rmcResponse = Buffer.alloc(9 + response.length);
                rmcResponse.writeUInt8(protocolId, 0);
                rmcResponse.writeUInt32LE(methodId | 0x8000, 1); // Set response bit
                rmcResponse.writeUInt32LE(callId, 5);
                response.copy(rmcResponse, 9);

                return this.createPacket(this.PACKET_TYPES.DATA, packet.sessionId, packet.sequenceId + 1, rmcResponse);
            }
        } catch (error) {
            this.logger.error('Error handling data packet:', error);
        }

        return null;
    }

    async handleDisconnect(packet, rinfo) {
        this.logger.debug(`Handling DISCONNECT for session ${packet.sessionId}`);
        this.sessions.delete(packet.sessionId);
        return this.createPacket(this.PACKET_TYPES.DISCONNECT, packet.sessionId, packet.sequenceId + 1, Buffer.alloc(0));
    }

    async handlePing(packet, rinfo) {
        this.logger.debug(`Handling PING for session ${packet.sessionId}`);
        return this.createPacket(this.PACKET_TYPES.PING, packet.sessionId, packet.sequenceId + 1, packet.payload);
    }

    createPacket(type, sessionId, sequenceId, payload) {
        const header = Buffer.alloc(12);
        header.writeUInt16LE(0xA1AF, 0); // Magic
        header.writeUInt16LE(12 + payload.length, 2); // Length
        header.writeUInt8(type, 4); // Type
        header.writeUInt8(0, 5); // Flags
        header.writeUInt16LE(sessionId, 6); // Session ID
        header.writeUInt16LE(sequenceId, 8); // Sequence ID
        header.writeUInt16LE(0, 10); // Connection signature

        return Buffer.concat([header, payload]);
    }

    generateSessionId() {
        return Math.floor(Math.random() * 0xFFFF) + 1;
    }
}

module.exports = NEXProtocol;
