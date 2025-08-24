const express = require('express');
const http = require('http');
const dgram = require('dgram');
const path = require('path');
const cors = require('cors');

const logger = require('./utils/logger');
const db = require('./config/database');
const apiRoutes = require('./routes/api');
const webRoutes = require('./routes/web');
const nintendoProtocols = require('./services/nintendo-protocols');
const authService = require('./services/auth');
const friendsService = require('./services/friends');
const mariokart7Service = require('./services/mariokart7');
const nintendoAuth = require('./middleware/nintendo-auth');
const { securityHeaders, cors: corsMiddleware, requestLogger, errorHandler } = require('./middleware/auth');

class Nintendo3DSServer {
    constructor() {
        this.app = express();
        this.httpServer = null;
        this.udpServer = null;
        this.clients = new Map();
        this.setupExpress();
        this.setupUDPServer();
    }

    setupExpress() {
        // Security and CORS
        this.app.use(securityHeaders);
        this.app.use(corsMiddleware);
        this.app.use(requestLogger);
        
        // Parse middleware
        this.app.use(express.json({ limit: '10mb' }));
        this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));
        
        // Static files
        this.app.use(express.static(path.join(__dirname, 'public')));
        
        // Routes
        this.app.use('/api', apiRoutes);
        this.app.use('/', webRoutes);
        
        // Error handling
        this.app.use(errorHandler);
    }

    setupUDPServer() {
        this.udpServer = dgram.createSocket('udp4');
        
        this.udpServer.on('message', async (msg, rinfo) => {
            try {
                await this.handleNintendoPacket(msg, rinfo);
            } catch (error) {
                logger.error('Error handling Nintendo packet:', error);
            }
        });

        this.udpServer.on('error', (err) => {
            logger.error('UDP server error:', err);
        });

        this.udpServer.on('listening', () => {
            const address = this.udpServer.address();
            logger.info(`Nintendo UDP server listening on ${address.address}:${address.port}`);
        });
    }

    async handleNintendoPacket(message, remoteInfo) {
        const packet = nintendoProtocols.parsePacket(message);
        
        if (!packet) {
            logger.warn('Invalid packet received from', remoteInfo);
            return;
        }

        logger.debug(`Nintendo packet: ${packet.type} from ${remoteInfo.address}:${remoteInfo.port}`);

        // Rate limiting check
        if (!nintendoAuth.checkAuthRateLimit(remoteInfo)) {
            logger.warn('Rate limit exceeded for', remoteInfo);
            return;
        }

        // Handle packet based on type
        switch (packet.type) {
            case 'AUTH_REQUEST':
                await this.handleAuthRequest(packet, remoteInfo);
                break;
            case 'FRIEND_LIST_REQUEST':
                await this.handleFriendListRequest(packet, remoteInfo);
                break;
            case 'MK7_LOBBY_JOIN':
                await this.handleMK7LobbyJoin(packet, remoteInfo);
                break;
            case 'MK7_RACE_DATA':
                await this.handleMK7RaceData(packet, remoteInfo);
                break;
            case 'HEARTBEAT':
                await this.handleHeartbeat(packet, remoteInfo);
                break;
            default:
                logger.warn('Unknown packet type:', packet.type);
        }
    }

    async handleAuthRequest(packet, remoteInfo) {
        try {
            const authResult = await authService.authenticate3DS(packet.data);
            
            if (authResult.success) {
                // Store client session
                const client = {
                    userId: authResult.userId,
                    consoleId: authResult.consoleId,
                    friendCode: authResult.friendCode,
                    address: remoteInfo.address,
                    port: remoteInfo.port,
                    lastSeen: Date.now(),
                    sessionToken: authResult.sessionToken
                };
                
                this.clients.set(authResult.consoleId, client);
                
                logger.info(`3DS authenticated: ${authResult.consoleId} (User: ${authResult.userId})`);
            } else {
                logger.warn(`3DS auth failed from ${remoteInfo.address}: ${authResult.error}`);
            }

            const response = nintendoProtocols.createAuthResponse(authResult);
            this.sendUDPResponse(response, remoteInfo);

        } catch (error) {
            logger.error('Auth request error:', error);
            const errorResponse = nintendoProtocols.createErrorPacket(3002);
            this.sendUDPResponse(errorResponse, remoteInfo);
        }
    }

    async handleFriendListRequest(packet, remoteInfo) {
        try {
            const session = await nintendoAuth.validateSession(packet.data.sessionToken, remoteInfo);
            if (!session) {
                logger.warn('Friend list request from unauthenticated client');
                return;
            }

            const friends = await friendsService.getFriendList(session.userId);
            const response = nintendoProtocols.createFriendListResponse(friends);
            this.sendUDPResponse(response, remoteInfo);
            
            logger.info(`Friend list sent to user ${session.userId}`);
        } catch (error) {
            logger.error('Friend list request error:', error);
        }
    }

    async handleMK7LobbyJoin(packet, remoteInfo) {
        try {
            const session = await nintendoAuth.validateSession(packet.data.sessionToken, remoteInfo);
            if (!session) {
                logger.warn('MK7 lobby join from unauthenticated client');
                return;
            }

            const lobbyResult = await mariokart7Service.joinLobby(session.userId, packet.data);
            const response = nintendoProtocols.createMK7LobbyResponse(lobbyResult);
            this.sendUDPResponse(response, remoteInfo);
            
            logger.info(`User ${session.userId} attempted to join MK7 lobby: ${lobbyResult.success}`);
        } catch (error) {
            logger.error('MK7 lobby join error:', error);
        }
    }

    async handleMK7RaceData(packet, remoteInfo) {
        try {
            const session = await nintendoAuth.validateSession(packet.data.sessionToken, remoteInfo);
            if (!session) return;

            await mariokart7Service.handleRaceData(session.userId, packet.data);
            
            // Update client activity
            nintendoAuth.updateClientActivity(remoteInfo, { 
                gameId: 'mario_kart_7',
                lastRaceData: Date.now()
            });

        } catch (error) {
            logger.error('MK7 race data error:', error);
        }
    }

    async handleHeartbeat(packet, remoteInfo) {
        try {
            const session = await nintendoAuth.validateSession(packet.data.sessionToken, remoteInfo);
            if (session) {
                nintendoAuth.updateClientActivity(remoteInfo, { 
                    lastHeartbeat: Date.now()
                });
            }
        } catch (error) {
            logger.error('Heartbeat error:', error);
        }
    }

    sendUDPResponse(data, remoteInfo) {
        if (!data || data.length === 0) {
            logger.warn('Attempted to send empty UDP response');
            return;
        }

        this.udpServer.send(data, remoteInfo.port, remoteInfo.address, (err) => {
            if (err) {
                logger.error('UDP send error:', err);
            }
        });
    }

    async initializeDatabase() {
        try {
            await db.initialize();
            logger.info('Database initialized successfully');
        } catch (error) {
            logger.error('Database initialization failed:', error);
            throw error;
        }
    }

    startCleanupInterval() {
        // Clean up inactive clients every 5 minutes
        setInterval(() => {
            const now = Date.now();
            const timeout = 5 * 60 * 1000; // 5 minutes
            
            let cleanedCount = 0;
            for (const [consoleId, client] of this.clients) {
                if (now - client.lastSeen > timeout) {
                    this.clients.delete(consoleId);
                    cleanedCount++;
                }
            }
            
            if (cleanedCount > 0) {
                logger.info(`Cleaned up ${cleanedCount} inactive clients`);
            }

            // Cleanup auth middleware
            nintendoAuth.cleanup();

            // Cleanup expired sessions
            authService.cleanupExpiredSessions().catch(err => {
                logger.error('Error cleaning up sessions:', err);
            });

            // Cleanup inactive lobbies
            mariokart7Service.cleanupInactiveLobbies();

        }, 60000); // Check every minute
    }

    async start() {
        try {
            // Initialize database first
            await this.initializeDatabase();

            const httpPort = process.env.PORT || 5000;
            const udpPort = process.env.UDP_PORT || 60000;

            // Start HTTP server
            this.httpServer = http.createServer(this.app);
            
            await new Promise((resolve, reject) => {
                this.httpServer.listen(httpPort, '0.0.0.0', (err) => {
                    if (err) reject(err);
                    else {
                        logger.info(`Nintendo 3DS Web Server running on port ${httpPort}`);
                        logger.info(`Web interface: http://localhost:${httpPort}`);
                        resolve();
                    }
                });
            });

            // Start UDP server for Nintendo protocols
            await new Promise((resolve, reject) => {
                this.udpServer.bind(udpPort, '0.0.0.0', (err) => {
                    if (err) reject(err);
                    else {
                        logger.info(`Nintendo 3DS Protocol Server listening on UDP port ${udpPort}`);
                        resolve();
                    }
                });
            });

            // Start cleanup intervals
            this.startCleanupInterval();

            logger.info('Nintendo 3DS Server started successfully');
            logger.info('Supported games: Mario Kart 7');
            logger.info('Features: Friend Lists, Online Multiplayer, Web Administration');

        } catch (error) {
            logger.error('Failed to start server:', error);
            throw error;
        }
    }

    async stop() {
        logger.info('Shutting down Nintendo 3DS Server...');

        if (this.httpServer) {
            await new Promise(resolve => {
                this.httpServer.close(resolve);
            });
        }

        if (this.udpServer) {
            this.udpServer.close();
        }

        await db.close();
        logger.info('Server stopped gracefully');
    }

    getServerStats() {
        return {
            connectedClients: this.clients.size,
            authStats: nintendoAuth.getStats(),
            uptime: process.uptime(),
            memoryUsage: process.memoryUsage()
        };
    }
}

// Create and start server
const server = new Nintendo3DSServer();

// Graceful shutdown handlers
process.on('SIGINT', async () => {
    logger.info('Received SIGINT, shutting down gracefully...');
    try {
        await server.stop();
        process.exit(0);
    } catch (error) {
        logger.error('Error during shutdown:', error);
        process.exit(1);
    }
});

process.on('SIGTERM', async () => {
    logger.info('Received SIGTERM, shutting down gracefully...');
    try {
        await server.stop();
        process.exit(0);
    } catch (error) {
        logger.error('Error during shutdown:', error);
        process.exit(1);
    }
});

process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception:', err);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled rejection at:', promise, 'reason:', reason);
    process.exit(1);
});

// Start the server
server.start().catch(err => {
    logger.error('Failed to start server:', err);
    process.exit(1);
});

module.exports = server;
