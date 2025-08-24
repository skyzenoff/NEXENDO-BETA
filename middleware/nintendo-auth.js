const authService = require('../services/auth');
const logger = require('../utils/logger');
const { ERROR_CODES } = require('../config/nintendo');

// Nintendo 3DS authentication middleware for UDP packets
class NintendoAuthMiddleware {
    constructor() {
        this.authenticatedClients = new Map();
        this.authAttempts = new Map();
    }

    // Validate session token from Nintendo 3DS packet
    async validateSession(sessionToken, remoteInfo) {
        try {
            if (!sessionToken) {
                return null;
            }

            const session = await authService.validateSession(sessionToken);
            
            if (session) {
                // Update client info
                const clientKey = `${remoteInfo.address}:${remoteInfo.port}`;
                this.authenticatedClients.set(clientKey, {
                    userId: session.userId,
                    consoleId: session.consoleId,
                    friendCode: session.friendCode,
                    lastSeen: Date.now(),
                    address: remoteInfo.address,
                    port: remoteInfo.port
                });
                
                return session;
            }
            
            return null;
        } catch (error) {
            logger.error('Nintendo session validation error:', error);
            return null;
        }
    }

    // Check if client is authenticated
    isAuthenticated(remoteInfo) {
        const clientKey = `${remoteInfo.address}:${remoteInfo.port}`;
        const client = this.authenticatedClients.get(clientKey);
        
        if (!client) {
            return false;
        }
        
        // Check if session is still valid (within 30 minutes)
        const sessionTimeout = 30 * 60 * 1000; // 30 minutes
        if (Date.now() - client.lastSeen > sessionTimeout) {
            this.authenticatedClients.delete(clientKey);
            return false;
        }
        
        // Update last seen
        client.lastSeen = Date.now();
        return true;
    }

    // Get authenticated client info
    getClient(remoteInfo) {
        const clientKey = `${remoteInfo.address}:${remoteInfo.port}`;
        return this.authenticatedClients.get(clientKey);
    }

    // Rate limiting for authentication attempts
    checkAuthRateLimit(remoteInfo) {
        const clientKey = `${remoteInfo.address}:${remoteInfo.port}`;
        const now = Date.now();
        
        if (!this.authAttempts.has(clientKey)) {
            this.authAttempts.set(clientKey, {
                count: 1,
                firstAttempt: now,
                lastAttempt: now
            });
            return true;
        }
        
        const attempts = this.authAttempts.get(clientKey);
        const windowMs = 15 * 60 * 1000; // 15 minutes
        const maxAttempts = 5;
        
        // Reset if window expired
        if (now - attempts.firstAttempt > windowMs) {
            attempts.count = 1;
            attempts.firstAttempt = now;
            attempts.lastAttempt = now;
            return true;
        }
        
        // Check if too many attempts
        if (attempts.count >= maxAttempts) {
            // Require 1 minute between attempts after limit reached
            if (now - attempts.lastAttempt < 60000) {
                return false;
            }
        }
        
        attempts.count++;
        attempts.lastAttempt = now;
        return true;
    }

    // Blacklist management
    isBlacklisted(remoteInfo) {
        // This could be extended to check against a database of banned IPs
        return false;
    }

    // Clean up old authentication data
    cleanup() {
        const now = Date.now();
        const timeout = 60 * 60 * 1000; // 1 hour
        
        // Clean up authenticated clients
        for (const [clientKey, client] of this.authenticatedClients) {
            if (now - client.lastSeen > timeout) {
                this.authenticatedClients.delete(clientKey);
                logger.info(`Cleaned up inactive client: ${clientKey}`);
            }
        }
        
        // Clean up auth attempts
        const authTimeout = 24 * 60 * 60 * 1000; // 24 hours
        for (const [clientKey, attempts] of this.authAttempts) {
            if (now - attempts.firstAttempt > authTimeout) {
                this.authAttempts.delete(clientKey);
            }
        }
    }

    // Get authentication statistics
    getStats() {
        return {
            authenticatedClients: this.authenticatedClients.size,
            authAttempts: this.authAttempts.size,
            clients: Array.from(this.authenticatedClients.values()).map(client => ({
                userId: client.userId,
                consoleId: client.consoleId,
                address: client.address,
                lastSeen: new Date(client.lastSeen).toISOString()
            }))
        };
    }

    // Force disconnect a client
    disconnectClient(consoleId) {
        for (const [clientKey, client] of this.authenticatedClients) {
            if (client.consoleId === consoleId) {
                this.authenticatedClients.delete(clientKey);
                logger.info(`Force disconnected client: ${consoleId}`);
                return true;
            }
        }
        return false;
    }

    // Get all authenticated clients
    getAuthenticatedClients() {
        return Array.from(this.authenticatedClients.values());
    }

    // Check if console ID is already connected from different IP
    isConsoleConnectedElsewhere(consoleId, currentRemoteInfo) {
        for (const [clientKey, client] of this.authenticatedClients) {
            if (client.consoleId === consoleId) {
                const currentKey = `${currentRemoteInfo.address}:${currentRemoteInfo.port}`;
                if (clientKey !== currentKey) {
                    return true;
                }
            }
        }
        return false;
    }

    // Update client activity
    updateClientActivity(remoteInfo, activityData = {}) {
        const clientKey = `${remoteInfo.address}:${remoteInfo.port}`;
        const client = this.authenticatedClients.get(clientKey);
        
        if (client) {
            client.lastSeen = Date.now();
            client.lastActivity = activityData;
        }
    }

    // Get clients by game
    getClientsByGame(gameId) {
        return Array.from(this.authenticatedClients.values())
            .filter(client => client.lastActivity && client.lastActivity.gameId === gameId);
    }

    // Broadcast authentication status change
    broadcastAuthChange(consoleId, status) {
        // This could be used to notify other services about auth changes
        logger.info(`Authentication status change: ${consoleId} - ${status}`);
    }
}

// Create singleton instance
const nintendoAuth = new NintendoAuthMiddleware();

// Start cleanup interval
setInterval(() => {
    nintendoAuth.cleanup();
}, 5 * 60 * 1000); // Clean up every 5 minutes

module.exports = nintendoAuth;
