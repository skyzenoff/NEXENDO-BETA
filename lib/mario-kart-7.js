const config = require('../config/config');

class MarioKart7 {
    constructor(database, logger) {
        this.database = database;
        this.logger = logger;
        this.activeRaces = new Map();
        this.lobbies = new Map();
    }

    async handleRMC(methodId, payload) {
        try {
            switch (methodId) {
                case 1: // JoinLobby
                    return await this.joinLobby(payload);
                case 2: // LeaveLobby
                    return await this.leaveLobby(payload);
                case 3: // StartRace
                    return await this.startRace(payload);
                case 4: // UpdateRaceProgress
                    return await this.updateRaceProgress(payload);
                case 5: // FinishRace
                    return await this.finishRace(payload);
                case 6: // GetRaceResults
                    return await this.getRaceResults(payload);
                case 7: // GetPlayerStats
                    return await this.getPlayerStats(payload);
                case 8: // UpdatePlayerStats
                    return await this.updatePlayerStats(payload);
                case 9: // GetLeaderboard
                    return await this.getLeaderboard(payload);
                case 10: // CreateRoom
                    return await this.createRoom(payload);
                case 11: // JoinRoom
                    return await this.joinRoom(payload);
                default:
                    this.logger.warn(`Unknown Mario Kart 7 method: ${methodId}`);
                    return this.createErrorResponse(0x80030002);
            }
        } catch (error) {
            this.logger.error('Error handling Mario Kart 7 RMC:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async joinLobby(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80030003);
            }

            const principalId = payload.readUInt32LE(0);
            const lobbyType = payload.readUInt32LE(4); // 0: Global, 1: Regional, 2: Friends

            this.logger.info(`Player ${principalId} joining lobby type ${lobbyType}`);

            // Get or create lobby
            let lobby = this.findAvailableLobby(lobbyType);
            if (!lobby) {
                lobby = this.createLobby(lobbyType);
            }

            // Add player to lobby
            const player = await this.database.getUserByPrincipalId(principalId);
            if (!player) {
                return this.createErrorResponse(0x80030004); // Player not found
            }

            if (lobby.players.length >= config.MARIO_KART_7.MAX_PLAYERS_PER_RACE) {
                return this.createErrorResponse(0x80030005); // Lobby full
            }

            lobby.players.push({
                principalId: player.principalId,
                username: player.username,
                joinedAt: Date.now(),
                ready: false
            });

            // Update player's current game
            await this.database.updateUserPresence(principalId, {
                currentGame: 'Mario Kart 7',
                gameMode: 'Lobby',
                lobbyId: lobby.id
            });

            this.logger.info(`Player ${principalId} joined lobby ${lobby.id} (${lobby.players.length}/${config.MARIO_KART_7.MAX_PLAYERS_PER_RACE})`);

            // Create response with lobby info
            const lobbyData = {
                lobbyId: lobby.id,
                players: lobby.players.map(p => ({
                    principalId: p.principalId,
                    username: p.username,
                    ready: p.ready
                })),
                maxPlayers: config.MARIO_KART_7.MAX_PLAYERS_PER_RACE,
                lobbyType: lobby.type
            };

            const lobbyJson = JSON.stringify(lobbyData);
            const response = Buffer.alloc(4 + lobbyJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            Buffer.from(lobbyJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error joining lobby:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async leaveLobby(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80030003);
            }

            const principalId = payload.readUInt32LE(0);
            const lobbyId = payload.readUInt32LE(4);

            this.logger.info(`Player ${principalId} leaving lobby ${lobbyId}`);

            const lobby = this.lobbies.get(lobbyId);
            if (!lobby) {
                return this.createErrorResponse(0x80030006); // Lobby not found
            }

            // Remove player from lobby
            lobby.players = lobby.players.filter(p => p.principalId !== principalId);

            // Clean up empty lobby
            if (lobby.players.length === 0) {
                this.lobbies.delete(lobbyId);
                this.logger.info(`Lobby ${lobbyId} removed (empty)`);
            }

            // Update player presence
            await this.database.updateUserPresence(principalId, {
                currentGame: null,
                gameMode: null,
                lobbyId: null
            });

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error leaving lobby:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async startRace(payload) {
        try {
            if (payload.length < 12) {
                return this.createErrorResponse(0x80030003);
            }

            const lobbyId = payload.readUInt32LE(0);
            const courseId = payload.readUInt32LE(4);
            const gameMode = payload.readUInt32LE(8);

            this.logger.info(`Starting race in lobby ${lobbyId}, course ${courseId}, mode ${gameMode}`);

            const lobby = this.lobbies.get(lobbyId);
            if (!lobby) {
                return this.createErrorResponse(0x80030006);
            }

            if (lobby.players.length < 2) {
                return this.createErrorResponse(0x80030007); // Not enough players
            }

            // Create race session
            const raceId = this.generateRaceId();
            const race = {
                id: raceId,
                lobbyId: lobbyId,
                courseId: courseId,
                gameMode: gameMode,
                players: lobby.players.map(p => ({
                    ...p,
                    position: 0,
                    lapTime: [],
                    finished: false,
                    finalTime: null
                })),
                startTime: Date.now(),
                status: 'active'
            };

            this.activeRaces.set(raceId, race);

            // Set timeout for race
            setTimeout(() => {
                if (this.activeRaces.has(raceId)) {
                    this.logger.info(`Race ${raceId} timed out`);
                    this.activeRaces.delete(raceId);
                }
            }, config.MARIO_KART_7.RACE_TIMEOUT);

            // Save race to database
            await this.database.createRace(race);

            this.logger.info(`Race ${raceId} started with ${race.players.length} players`);

            const raceData = {
                raceId: raceId,
                courseId: courseId,
                gameMode: gameMode,
                startTime: race.startTime,
                players: race.players.map(p => ({
                    principalId: p.principalId,
                    username: p.username
                }))
            };

            const raceJson = JSON.stringify(raceData);
            const response = Buffer.alloc(4 + raceJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            Buffer.from(raceJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error starting race:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async updateRaceProgress(payload) {
        try {
            if (payload.length < 16) {
                return this.createErrorResponse(0x80030003);
            }

            const raceId = payload.readUInt32LE(0);
            const principalId = payload.readUInt32LE(4);
            const position = payload.readUInt32LE(8);
            const lapTime = payload.readUInt32LE(12);

            const race = this.activeRaces.get(raceId);
            if (!race) {
                return this.createErrorResponse(0x80030008); // Race not found
            }

            // Update player progress
            const player = race.players.find(p => p.principalId === principalId);
            if (player) {
                player.position = position;
                player.lapTime.push(lapTime);

                this.logger.debug(`Race ${raceId}: Player ${principalId} position ${position}, lap time ${lapTime}ms`);
            }

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error updating race progress:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async finishRace(payload) {
        try {
            if (payload.length < 12) {
                return this.createErrorResponse(0x80030003);
            }

            const raceId = payload.readUInt32LE(0);
            const principalId = payload.readUInt32LE(4);
            const finalTime = payload.readUInt32LE(8);

            this.logger.info(`Player ${principalId} finished race ${raceId} with time ${finalTime}ms`);

            const race = this.activeRaces.get(raceId);
            if (!race) {
                return this.createErrorResponse(0x80030008);
            }

            // Update player finish status
            const player = race.players.find(p => p.principalId === principalId);
            if (player) {
                player.finished = true;
                player.finalTime = finalTime;
                player.finishPosition = race.players.filter(p => p.finished).length;
            }

            // Check if all players finished
            const allFinished = race.players.every(p => p.finished);
            if (allFinished) {
                race.status = 'completed';
                race.endTime = Date.now();

                // Save final race results
                await this.database.updateRaceResults(raceId, race.players);
                
                // Update player statistics
                for (const player of race.players) {
                    await this.updatePlayerStatistics(player.principalId, player.finishPosition, race.players.length);
                }

                this.logger.info(`Race ${raceId} completed`);
            }

            const response = Buffer.alloc(8);
            response.writeUInt32LE(0, 0); // Success
            response.writeUInt32LE(player ? player.finishPosition : 0, 4); // Finish position
            return response;

        } catch (error) {
            this.logger.error('Error finishing race:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async getRaceResults(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80030003);
            }

            const raceId = payload.readUInt32LE(0);
            const race = await this.database.getRaceResults(raceId);

            if (!race) {
                return this.createErrorResponse(0x80030008);
            }

            const results = {
                raceId: race.id,
                courseId: race.courseId,
                startTime: race.startTime,
                endTime: race.endTime,
                players: race.players.sort((a, b) => a.finishPosition - b.finishPosition)
            };

            const resultsJson = JSON.stringify(results);
            const response = Buffer.alloc(4 + resultsJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            Buffer.from(resultsJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error getting race results:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    async getPlayerStats(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80030003);
            }

            const principalId = payload.readUInt32LE(0);
            const stats = await this.database.getPlayerStats(principalId);

            const statsData = {
                principalId: principalId,
                racesPlayed: stats.racesPlayed || 0,
                wins: stats.wins || 0,
                bestTime: stats.bestTime || null,
                rating: stats.rating || 1000
            };

            const statsJson = JSON.stringify(statsData);
            const response = Buffer.alloc(4 + statsJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            Buffer.from(statsJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error getting player stats:', error);
            return this.createErrorResponse(0x80030001);
        }
    }

    findAvailableLobby(lobbyType) {
        for (const [id, lobby] of this.lobbies) {
            if (lobby.type === lobbyType && lobby.players.length < config.MARIO_KART_7.MAX_PLAYERS_PER_RACE) {
                return lobby;
            }
        }
        return null;
    }

    createLobby(lobbyType) {
        const lobbyId = this.generateLobbyId();
        const lobby = {
            id: lobbyId,
            type: lobbyType,
            players: [],
            createdAt: Date.now()
        };

        this.lobbies.set(lobbyId, lobby);

        // Set timeout for empty lobby
        setTimeout(() => {
            const currentLobby = this.lobbies.get(lobbyId);
            if (currentLobby && currentLobby.players.length === 0) {
                this.lobbies.delete(lobbyId);
                this.logger.info(`Empty lobby ${lobbyId} cleaned up`);
            }
        }, config.MARIO_KART_7.LOBBY_TIMEOUT);

        this.logger.info(`Created new lobby ${lobbyId} (type: ${lobbyType})`);
        return lobby;
    }

    async updatePlayerStatistics(principalId, position, totalPlayers) {
        try {
            const stats = await this.database.getPlayerStats(principalId);
            
            const newStats = {
                racesPlayed: (stats.racesPlayed || 0) + 1,
                wins: stats.wins || 0,
                rating: stats.rating || 1000
            };

            if (position === 1) {
                newStats.wins += 1;
            }

            // Simple rating calculation (could be more sophisticated)
            const expectedScore = 1 / totalPlayers;
            const actualScore = (totalPlayers - position + 1) / totalPlayers;
            const k = 32; // K-factor for rating adjustment
            newStats.rating += Math.round(k * (actualScore - expectedScore));

            await this.database.updatePlayerStats(principalId, newStats);
            this.logger.debug(`Updated stats for player ${principalId}: ${JSON.stringify(newStats)}`);

        } catch (error) {
            this.logger.error('Error updating player statistics:', error);
        }
    }

    generateLobbyId() {
        return Math.floor(Math.random() * 1000000) + 1;
    }

    generateRaceId() {
        return Math.floor(Math.random() * 1000000) + 1000000;
    }

    createErrorResponse(errorCode) {
        const response = Buffer.alloc(4);
        response.writeUInt32LE(errorCode, 0);
        return response;
    }
}

module.exports = MarioKart7;
