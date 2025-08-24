const db = require('../config/database');
const logger = require('../utils/logger');
const { MK7 } = require('../config/nintendo');

class MarioKart7Service {
    constructor() {
        this.activeLobbies = new Map();
        this.activeSessions = new Map();
        this.raceData = new Map();
    }

    async joinLobby(userId, lobbyData) {
        try {
            const { lobbyId, trackId, gameMode, maxPlayers } = this.parseLobbyData(lobbyData);
            
            // Check if user is already in a lobby
            const existingSession = await this.getUserSession(userId);
            if (existingSession) {
                await this.leaveLobby(userId);
            }

            let lobby;
            
            if (lobbyId) {
                // Join existing lobby
                lobby = this.activeLobbies.get(lobbyId);
                if (!lobby) {
                    return { success: false, error: 'Lobby not found' };
                }
                
                if (lobby.players.length >= lobby.maxPlayers) {
                    return { success: false, error: 'Lobby is full' };
                }
                
                if (lobby.status === 'racing') {
                    return { success: false, error: 'Race in progress' };
                }
            } else {
                // Create new lobby
                lobbyId = this.generateLobbyId();
                lobby = {
                    id: lobbyId,
                    hostUserId: userId,
                    trackId: trackId || 0x00, // Default to Luigi Raceway
                    gameMode: gameMode || 'grand_prix',
                    maxPlayers: Math.min(maxPlayers || 8, MK7.MAX_LOBBY_SIZE),
                    players: [],
                    status: 'waiting', // waiting, countdown, racing, finished
                    createdAt: Date.now(),
                    raceStartTime: null
                };
                
                this.activeLobbies.set(lobbyId, lobby);
                logger.info(`Created new MK7 lobby ${lobbyId} by user ${userId}`);
            }
            
            // Add player to lobby
            const playerData = await this.getPlayerData(userId);
            lobby.players.push({
                userId: userId,
                friendCode: playerData.friend_code,
                character: playerData.character || 0x00, // Default to Mario
                kart: playerData.kart || 0x00,
                position: 0,
                finished: false,
                raceTime: 0
            });
            
            // Store session
            await db.run(`
                INSERT OR REPLACE INTO game_sessions 
                (user_id, game_id, session_data, created_at)
                VALUES (?, ?, ?, datetime('now'))
            `, [userId, 'mario_kart_7', JSON.stringify({
                lobbyId: lobbyId,
                role: lobby.hostUserId === userId ? 'host' : 'player'
            })]);
            
            logger.info(`User ${userId} joined MK7 lobby ${lobbyId}`);
            
            return {
                success: true,
                lobbyId: lobbyId,
                lobby: this.serializeLobby(lobby),
                isHost: lobby.hostUserId === userId
            };
            
        } catch (error) {
            logger.error('Error joining MK7 lobby:', error);
            return { success: false, error: 'Failed to join lobby' };
        }
    }

    async leaveLobby(userId) {
        try {
            const session = await this.getUserSession(userId);
            if (!session) {
                return { success: false, error: 'Not in a lobby' };
            }
            
            const sessionData = JSON.parse(session.session_data);
            const lobby = this.activeLobbies.get(sessionData.lobbyId);
            
            if (lobby) {
                // Remove player from lobby
                lobby.players = lobby.players.filter(p => p.userId !== userId);
                
                // If host left, assign new host or close lobby
                if (lobby.hostUserId === userId) {
                    if (lobby.players.length > 0) {
                        lobby.hostUserId = lobby.players[0].userId;
                        logger.info(`New host assigned for lobby ${lobby.id}: ${lobby.hostUserId}`);
                    } else {
                        this.activeLobbies.delete(lobby.id);
                        logger.info(`Lobby ${lobby.id} closed - no players remaining`);
                    }
                }
            }
            
            // Remove session
            await db.run('DELETE FROM game_sessions WHERE user_id = ?', [userId]);
            
            logger.info(`User ${userId} left MK7 lobby`);
            return { success: true };
            
        } catch (error) {
            logger.error('Error leaving MK7 lobby:', error);
            return { success: false, error: 'Failed to leave lobby' };
        }
    }

    async startRace(hostUserId, raceSettings) {
        try {
            const session = await this.getUserSession(hostUserId);
            if (!session) {
                return { success: false, error: 'Not in a lobby' };
            }
            
            const sessionData = JSON.parse(session.session_data);
            const lobby = this.activeLobbies.get(sessionData.lobbyId);
            
            if (!lobby || lobby.hostUserId !== hostUserId) {
                return { success: false, error: 'Not lobby host' };
            }
            
            if (lobby.players.length < 2) {
                return { success: false, error: 'Need at least 2 players to start race' };
            }
            
            // Update lobby status
            lobby.status = 'racing';
            lobby.raceStartTime = Date.now();
            lobby.trackId = raceSettings.trackId || lobby.trackId;
            
            // Reset player race data
            lobby.players.forEach(player => {
                player.position = 0;
                player.finished = false;
                player.raceTime = 0;
            });
            
            // Store race data
            const raceId = `race_${lobby.id}_${Date.now()}`;
            this.raceData.set(raceId, {
                lobbyId: lobby.id,
                trackId: lobby.trackId,
                players: [...lobby.players],
                startTime: lobby.raceStartTime,
                status: 'active'
            });
            
            logger.info(`Race started in lobby ${lobby.id} by host ${hostUserId}`);
            
            return {
                success: true,
                raceId: raceId,
                trackId: lobby.trackId,
                players: lobby.players.map(p => ({
                    userId: p.userId,
                    character: p.character,
                    kart: p.kart
                }))
            };
            
        } catch (error) {
            logger.error('Error starting race:', error);
            return { success: false, error: 'Failed to start race' };
        }
    }

    async handleRaceData(userId, raceDataPacket) {
        try {
            const session = await this.getUserSession(userId);
            if (!session) return;
            
            const sessionData = JSON.parse(session.session_data);
            const lobby = this.activeLobbies.get(sessionData.lobbyId);
            
            if (!lobby || lobby.status !== 'racing') return;
            
            const player = lobby.players.find(p => p.userId === userId);
            if (!player) return;
            
            // Parse race data (position, lap, etc.)
            const raceData = this.parseRaceData(raceDataPacket);
            
            // Update player data
            player.position = raceData.position;
            player.currentLap = raceData.lap;
            player.lapTime = raceData.lapTime;
            
            // Check if player finished
            if (raceData.finished && !player.finished) {
                player.finished = true;
                player.raceTime = Date.now() - lobby.raceStartTime;
                player.finalPosition = lobby.players.filter(p => p.finished).length;
                
                logger.info(`User ${userId} finished race in position ${player.finalPosition}`);
                
                // Check if race is complete
                const finishedPlayers = lobby.players.filter(p => p.finished).length;
                if (finishedPlayers === lobby.players.length) {
                    await this.finishRace(lobby.id);
                }
            }
            
        } catch (error) {
            logger.error('Error handling race data:', error);
        }
    }

    async finishRace(lobbyId) {
        try {
            const lobby = this.activeLobbies.get(lobbyId);
            if (!lobby) return;
            
            lobby.status = 'finished';
            
            // Store race results
            await db.run(`
                INSERT INTO race_results 
                (lobby_id, track_id, race_data, created_at)
                VALUES (?, ?, ?, datetime('now'))
            `, [lobbyId, lobby.trackId, JSON.stringify({
                players: lobby.players,
                startTime: lobby.raceStartTime,
                duration: Date.now() - lobby.raceStartTime
            })]);
            
            // Reset lobby for next race
            setTimeout(() => {
                if (lobby.status === 'finished') {
                    lobby.status = 'waiting';
                    lobby.raceStartTime = null;
                }
            }, 10000); // 10 second delay
            
            logger.info(`Race finished in lobby ${lobbyId}`);
            
        } catch (error) {
            logger.error('Error finishing race:', error);
        }
    }

    async getActiveLobbies() {
        try {
            const lobbies = Array.from(this.activeLobbies.values())
                .filter(lobby => lobby.status === 'waiting')
                .map(lobby => this.serializeLobby(lobby));
                
            return lobbies;
        } catch (error) {
            logger.error('Error getting active lobbies:', error);
            return [];
        }
    }

    async getUserSession(userId) {
        try {
            return await db.get(`
                SELECT * FROM game_sessions 
                WHERE user_id = ? AND game_id = 'mario_kart_7'
            `, [userId]);
        } catch (error) {
            logger.error('Error getting user session:', error);
            return null;
        }
    }

    async getPlayerData(userId) {
        try {
            return await db.get('SELECT * FROM users WHERE id = ?', [userId]);
        } catch (error) {
            logger.error('Error getting player data:', error);
            return {};
        }
    }

    parseLobbyData(buffer) {
        try {
            let offset = 0;
            
            // Lobby ID (optional, 8 bytes)
            const lobbyId = buffer.readBigUInt64BE(offset).toString();
            offset += 8;
            
            // Track ID (2 bytes)
            const trackId = buffer.readUInt16BE(offset);
            offset += 2;
            
            // Game mode (1 byte)
            const gameMode = buffer.readUInt8(offset);
            offset += 1;
            
            // Max players (1 byte)
            const maxPlayers = buffer.readUInt8(offset);
            
            return {
                lobbyId: lobbyId !== '0' ? lobbyId : null,
                trackId,
                gameMode: gameMode === 0 ? 'grand_prix' : 'vs_race',
                maxPlayers
            };
        } catch (error) {
            logger.error('Error parsing lobby data:', error);
            return {};
        }
    }

    parseRaceData(buffer) {
        try {
            let offset = 0;
            
            // Position data (4 bytes each for x, y, z)
            const x = buffer.readFloatBE(offset);
            offset += 4;
            const y = buffer.readFloatBE(offset);
            offset += 4;
            const z = buffer.readFloatBE(offset);
            offset += 4;
            
            // Current lap (1 byte)
            const lap = buffer.readUInt8(offset);
            offset += 1;
            
            // Race position (1 byte)
            const position = buffer.readUInt8(offset);
            offset += 1;
            
            // Lap time (4 bytes)
            const lapTime = buffer.readUInt32BE(offset);
            offset += 4;
            
            // Finished flag (1 byte)
            const finished = buffer.readUInt8(offset) === 1;
            
            return {
                position: { x, y, z },
                lap,
                position: position,
                lapTime,
                finished
            };
        } catch (error) {
            logger.error('Error parsing race data:', error);
            return {};
        }
    }

    generateLobbyId() {
        return Date.now().toString() + Math.random().toString(36).substr(2, 5);
    }

    serializeLobby(lobby) {
        return {
            id: lobby.id,
            hostUserId: lobby.hostUserId,
            trackId: lobby.trackId,
            trackName: this.getTrackName(lobby.trackId),
            gameMode: lobby.gameMode,
            maxPlayers: lobby.maxPlayers,
            currentPlayers: lobby.players.length,
            players: lobby.players.map(p => ({
                userId: p.userId,
                friendCode: p.friendCode,
                character: p.character,
                kart: p.kart
            })),
            status: lobby.status,
            createdAt: lobby.createdAt
        };
    }

    getTrackName(trackId) {
        const track = Object.values(MK7.TRACKS).find(t => t.id === trackId);
        return track ? track.name : 'Unknown Track';
    }

    cleanupInactiveLobbies() {
        const now = Date.now();
        const timeout = MK7.LOBBY_TIMEOUT;
        
        for (const [lobbyId, lobby] of this.activeLobbies) {
            if (now - lobby.createdAt > timeout && lobby.status === 'waiting') {
                this.activeLobbies.delete(lobbyId);
                logger.info(`Cleaned up inactive lobby: ${lobbyId}`);
            }
        }
    }
}

module.exports = new MarioKart7Service();
