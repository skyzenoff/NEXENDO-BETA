const crypto = require('crypto');
const db = require('../config/database');
const logger = require('../utils/logger');
const { ENCRYPTION } = require('../config/nintendo');

class AuthService {
    async authenticate3DS(authData) {
        try {
            // Parse authentication data from 3DS console
            const { consoleId, friendCode, localFriendCodeSeed, nnaId, principalId } = this.parseAuthData(authData);
            
            if (!consoleId || !friendCode) {
                return { success: false, error: 'Invalid authentication data' };
            }

            // Check if console is banned
            const banCheck = await db.get(
                'SELECT id FROM banned_consoles WHERE console_id = ?',
                [consoleId]
            );
            
            if (banCheck) {
                return { success: false, error: 'Console is banned' };
            }

            // Get or create user
            let user = await db.get(
                'SELECT * FROM users WHERE console_id = ?',
                [consoleId]
            );

            if (!user) {
                // Create new user
                const result = await db.run(
                    `INSERT INTO users (console_id, friend_code, local_friend_code_seed, nna_id, principal_id, created_at, last_login)
                     VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
                    [consoleId, friendCode, localFriendCodeSeed, nnaId, principalId]
                );
                
                user = {
                    id: result.id,
                    console_id: consoleId,
                    friend_code: friendCode,
                    local_friend_code_seed: localFriendCodeSeed,
                    nna_id: nnaId,
                    principal_id: principalId
                };
                
                logger.info(`New 3DS user registered: ${consoleId}`);
            } else {
                // Update last login
                await db.run(
                    'UPDATE users SET last_login = datetime("now") WHERE id = ?',
                    [user.id]
                );
                
                logger.info(`3DS user login: ${consoleId}`);
            }

            // Generate session token
            const sessionToken = this.generateSessionToken(user.id, consoleId);
            
            // Store session
            await db.run(
                `INSERT OR REPLACE INTO user_sessions (user_id, session_token, expires_at)
                 VALUES (?, ?, datetime('now', '+24 hours'))`,
                [user.id, sessionToken]
            );

            return {
                success: true,
                userId: user.id,
                consoleId: consoleId,
                sessionToken: sessionToken,
                friendCode: friendCode
            };

        } catch (error) {
            logger.error('Authentication error:', error);
            return { success: false, error: 'Authentication failed' };
        }
    }

    parseAuthData(buffer) {
        try {
            // Nintendo 3DS authentication packet structure (simplified)
            // This would need to match the actual 3DS protocol
            let offset = 0;
            
            // Console ID (16 bytes)
            const consoleId = buffer.slice(offset, offset + 16).toString('hex');
            offset += 16;
            
            // Friend Code (8 bytes)
            const friendCode = buffer.readBigUInt64BE(offset).toString();
            offset += 8;
            
            // Local Friend Code Seed (8 bytes)
            const localFriendCodeSeed = buffer.readBigUInt64BE(offset).toString();
            offset += 8;
            
            // NNA ID (4 bytes)
            const nnaId = buffer.readUInt32BE(offset);
            offset += 4;
            
            // Principal ID (4 bytes)
            const principalId = buffer.readUInt32BE(offset);
            offset += 4;

            return {
                consoleId,
                friendCode,
                localFriendCodeSeed,
                nnaId,
                principalId
            };
        } catch (error) {
            logger.error('Error parsing auth data:', error);
            throw new Error('Invalid auth data format');
        }
    }

    generateSessionToken(userId, consoleId) {
        const data = `${userId}:${consoleId}:${Date.now()}`;
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    async validateSession(sessionToken) {
        try {
            const session = await db.get(
                `SELECT us.*, u.console_id, u.friend_code 
                 FROM user_sessions us
                 JOIN users u ON us.user_id = u.id
                 WHERE us.session_token = ? AND us.expires_at > datetime('now')`,
                [sessionToken]
            );

            if (!session) {
                return null;
            }

            // Update session expiry
            await db.run(
                `UPDATE user_sessions SET expires_at = datetime('now', '+24 hours') 
                 WHERE session_token = ?`,
                [sessionToken]
            );

            return {
                userId: session.user_id,
                consoleId: session.console_id,
                friendCode: session.friend_code
            };
        } catch (error) {
            logger.error('Session validation error:', error);
            return null;
        }
    }

    async createWebSession(username, password) {
        try {
            // Simple admin authentication (in production, use proper password hashing)
            const adminUser = process.env.ADMIN_USERNAME || 'admin';
            const adminPass = process.env.ADMIN_PASSWORD || 'nintendo3ds';
            
            if (username === adminUser && password === adminPass) {
                const sessionToken = crypto.randomBytes(32).toString('hex');
                
                // Store web session (you might want to use a different table)
                await db.run(
                    `INSERT OR REPLACE INTO web_sessions (username, session_token, expires_at)
                     VALUES (?, ?, datetime('now', '+8 hours'))`,
                    [username, sessionToken]
                );
                
                return { success: true, sessionToken };
            }
            
            return { success: false, error: 'Invalid credentials' };
        } catch (error) {
            logger.error('Web session creation error:', error);
            return { success: false, error: 'Authentication failed' };
        }
    }

    async validateWebSession(sessionToken) {
        try {
            const session = await db.get(
                `SELECT * FROM web_sessions 
                 WHERE session_token = ? AND expires_at > datetime('now')`,
                [sessionToken]
            );

            if (session) {
                // Update session expiry
                await db.run(
                    `UPDATE web_sessions SET expires_at = datetime('now', '+8 hours') 
                     WHERE session_token = ?`,
                    [sessionToken]
                );
                return { username: session.username };
            }
            
            return null;
        } catch (error) {
            logger.error('Web session validation error:', error);
            return null;
        }
    }

    async cleanupExpiredSessions() {
        try {
            const result = await db.run(
                `DELETE FROM user_sessions WHERE expires_at <= datetime('now')`
            );
            
            const webResult = await db.run(
                `DELETE FROM web_sessions WHERE expires_at <= datetime('now')`
            );
            
            if (result.changes > 0 || webResult.changes > 0) {
                logger.info(`Cleaned up ${result.changes} user sessions and ${webResult.changes} web sessions`);
            }
        } catch (error) {
            logger.error('Session cleanup error:', error);
        }
    }
}

module.exports = new AuthService();
