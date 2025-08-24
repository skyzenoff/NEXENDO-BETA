const express = require('express');
const router = express.Router();
const authService = require('../services/auth');
const friendsService = require('../services/friends');
const mariokart7Service = require('../services/mariokart7');
const { webAuth } = require('../middleware/auth');
const db = require('../config/database');
const logger = require('../utils/logger');

// Authentication endpoints
router.post('/auth/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password required' });
        }
        
        const result = await authService.createWebSession(username, password);
        
        if (result.success) {
            res.json({ 
                success: true, 
                sessionToken: result.sessionToken,
                message: 'Login successful'
            });
        } else {
            res.status(401).json({ error: result.error });
        }
    } catch (error) {
        logger.error('Login error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.post('/auth/logout', webAuth, async (req, res) => {
    try {
        await db.run('DELETE FROM web_sessions WHERE session_token = ?', [req.sessionToken]);
        res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
        logger.error('Logout error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// User management endpoints
router.get('/users', async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 50;
        const offset = (page - 1) * limit;
        
        const users = await db.all(`
            SELECT 
                id,
                console_id,
                friend_code,
                nna_id,
                principal_id,
                created_at,
                last_login,
                CASE 
                    WHEN last_login > datetime('now', '-5 minutes') THEN 'online'
                    WHEN last_login > datetime('now', '-1 hour') THEN 'away'
                    ELSE 'offline'
                END as status
            FROM users
            ORDER BY last_login DESC
            LIMIT ? OFFSET ?
        `, [limit, offset]);
        
        const totalUsers = await db.get('SELECT COUNT(*) as count FROM users');
        
        res.json({
            users: users,
            pagination: {
                page: page,
                limit: limit,
                total: totalUsers.count,
                pages: Math.ceil(totalUsers.count / limit)
            }
        });
    } catch (error) {
        logger.error('Error fetching users:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/users/:id', async (req, res) => {
    try {
        const userId = req.params.id;
        
        const user = await db.get(`
            SELECT 
                id,
                console_id,
                friend_code,
                nna_id,
                principal_id,
                created_at,
                last_login
            FROM users
            WHERE id = ?
        `, [userId]);
        
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        // Get friend count
        const friendCount = await db.get(`
            SELECT COUNT(*) as count FROM friendships 
            WHERE (user1_id = ? OR user2_id = ?) AND status = 'accepted'
        `, [userId, userId]);
        
        // Get recent game sessions
        const sessions = await db.all(`
            SELECT game_id, session_data, created_at
            FROM game_sessions
            WHERE user_id = ?
            ORDER BY created_at DESC
            LIMIT 10
        `, [userId]);
        
        user.friendCount = friendCount.count;
        user.recentSessions = sessions;
        
        res.json(user);
    } catch (error) {
        logger.error('Error fetching user:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.delete('/users/:id/ban', webAuth, async (req, res) => {
    try {
        const userId = req.params.id;
        const { reason } = req.body;
        
        const user = await db.get('SELECT console_id FROM users WHERE id = ?', [userId]);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        await db.run(`
            INSERT INTO banned_consoles (console_id, reason, banned_at)
            VALUES (?, ?, datetime('now'))
        `, [user.console_id, reason || 'No reason provided']);
        
        logger.info(`User ${userId} (console ${user.console_id}) banned: ${reason}`);
        res.json({ success: true, message: 'User banned successfully' });
    } catch (error) {
        logger.error('Error banning user:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Friend system endpoints
router.get('/friends', async (req, res) => {
    try {
        const friendships = await db.all(`
            SELECT 
                f.id,
                f.status,
                f.created_at,
                u1.friend_code as user1_friend_code,
                u1.nna_id as user1_nna_id,
                u2.friend_code as user2_friend_code,
                u2.nna_id as user2_nna_id
            FROM friendships f
            JOIN users u1 ON f.user1_id = u1.id
            JOIN users u2 ON f.user2_id = u2.id
            ORDER BY f.created_at DESC
            LIMIT 100
        `);
        
        res.json(friendships);
    } catch (error) {
        logger.error('Error fetching friendships:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Mario Kart 7 endpoints
router.get('/mk7/lobbies', async (req, res) => {
    try {
        const lobbies = await mariokart7Service.getActiveLobbies();
        res.json(lobbies);
    } catch (error) {
        logger.error('Error fetching MK7 lobbies:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

router.get('/mk7/races', async (req, res) => {
    try {
        const races = await db.all(`
            SELECT 
                lobby_id,
                track_id,
                race_data,
                created_at
            FROM race_results
            ORDER BY created_at DESC
            LIMIT 50
        `);
        
        const racesWithDetails = races.map(race => ({
            ...race,
            race_data: JSON.parse(race.race_data)
        }));
        
        res.json(racesWithDetails);
    } catch (error) {
        logger.error('Error fetching MK7 races:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Server statistics
router.get('/stats', async (req, res) => {
    try {
        // Get basic stats
        const totalUsers = await db.get('SELECT COUNT(*) as count FROM users');
        const onlineUsers = await db.get(`
            SELECT COUNT(*) as count FROM users 
            WHERE last_login > datetime('now', '-5 minutes')
        `);
        const totalFriendships = await db.get(`
            SELECT COUNT(*) as count FROM friendships 
            WHERE status = 'accepted'
        `);
        const activeSessions = await db.get(`
            SELECT COUNT(*) as count FROM game_sessions
        `);
        
        // Get registration stats for the last 7 days
        const registrationStats = await db.all(`
            SELECT 
                DATE(created_at) as date,
                COUNT(*) as count
            FROM users
            WHERE created_at >= datetime('now', '-7 days')
            GROUP BY DATE(created_at)
            ORDER BY date DESC
        `);
        
        // Get active game stats
        const gameStats = await db.all(`
            SELECT 
                game_id,
                COUNT(*) as active_sessions
            FROM game_sessions
            GROUP BY game_id
        `);
        
        res.json({
            totalUsers: totalUsers.count,
            onlineUsers: onlineUsers.count,
            totalFriendships: totalFriendships.count,
            activeSessions: activeSessions.count,
            registrationStats: registrationStats,
            gameStats: gameStats
        });
    } catch (error) {
        logger.error('Error fetching stats:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Server logs
router.get('/logs', async (req, res) => {
    try {
        const level = req.query.level || 'info';
        const limit = parseInt(req.query.limit) || 100;
        
        // This would require implementing a log storage system
        // For now, return empty array
        res.json([]);
    } catch (error) {
        logger.error('Error fetching logs:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// Server control
router.post('/server/cleanup', webAuth, async (req, res) => {
    try {
        // Clean up expired sessions
        await authService.cleanupExpiredSessions();
        
        // Clean up inactive lobbies
        mariokart7Service.cleanupInactiveLobbies();
        
        res.json({ success: true, message: 'Cleanup completed' });
    } catch (error) {
        logger.error('Error during cleanup:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

module.exports = router;
