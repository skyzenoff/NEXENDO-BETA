const db = require('../config/database');
const logger = require('../utils/logger');

class FriendsService {
    async getFriendList(userId) {
        try {
            const friends = await db.all(`
                SELECT 
                    u.id,
                    u.friend_code,
                    u.console_id,
                    u.nna_id,
                    u.last_login,
                    f.created_at as friends_since,
                    CASE 
                        WHEN u.last_login > datetime('now', '-5 minutes') THEN 'online'
                        WHEN u.last_login > datetime('now', '-1 hour') THEN 'away'
                        ELSE 'offline'
                    END as status
                FROM friendships f
                JOIN users u ON (
                    (f.user1_id = ? AND f.user2_id = u.id) OR 
                    (f.user2_id = ? AND f.user1_id = u.id)
                )
                WHERE f.status = 'accepted' AND u.id != ?
                ORDER BY u.last_login DESC
            `, [userId, userId, userId]);

            logger.info(`Retrieved ${friends.length} friends for user ${userId}`);
            return friends;
        } catch (error) {
            logger.error('Error getting friend list:', error);
            throw error;
        }
    }

    async sendFriendRequest(fromUserId, toFriendCode) {
        try {
            // Find target user by friend code
            const targetUser = await db.get(
                'SELECT id, friend_code FROM users WHERE friend_code = ?',
                [toFriendCode]
            );

            if (!targetUser) {
                return { success: false, error: 'Friend code not found' };
            }

            if (targetUser.id === fromUserId) {
                return { success: false, error: 'Cannot add yourself as friend' };
            }

            // Check if friendship already exists
            const existingFriendship = await db.get(`
                SELECT * FROM friendships 
                WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
            `, [fromUserId, targetUser.id, targetUser.id, fromUserId]);

            if (existingFriendship) {
                if (existingFriendship.status === 'accepted') {
                    return { success: false, error: 'Already friends' };
                } else if (existingFriendship.status === 'pending') {
                    return { success: false, error: 'Friend request already sent' };
                }
            }

            // Create friend request
            await db.run(`
                INSERT INTO friendships (user1_id, user2_id, status, created_at)
                VALUES (?, ?, 'pending', datetime('now'))
            `, [fromUserId, targetUser.id]);

            logger.info(`Friend request sent from user ${fromUserId} to user ${targetUser.id}`);
            return { success: true, targetUser: { id: targetUser.id, friendCode: targetUser.friend_code } };

        } catch (error) {
            logger.error('Error sending friend request:', error);
            return { success: false, error: 'Failed to send friend request' };
        }
    }

    async acceptFriendRequest(userId, requestId) {
        try {
            // Verify the request exists and is for this user
            const request = await db.get(`
                SELECT * FROM friendships 
                WHERE id = ? AND user2_id = ? AND status = 'pending'
            `, [requestId, userId]);

            if (!request) {
                return { success: false, error: 'Friend request not found' };
            }

            // Accept the request
            await db.run(`
                UPDATE friendships 
                SET status = 'accepted', updated_at = datetime('now')
                WHERE id = ?
            `, [requestId]);

            logger.info(`Friend request ${requestId} accepted by user ${userId}`);
            return { success: true };

        } catch (error) {
            logger.error('Error accepting friend request:', error);
            return { success: false, error: 'Failed to accept friend request' };
        }
    }

    async rejectFriendRequest(userId, requestId) {
        try {
            const request = await db.get(`
                SELECT * FROM friendships 
                WHERE id = ? AND user2_id = ? AND status = 'pending'
            `, [requestId, userId]);

            if (!request) {
                return { success: false, error: 'Friend request not found' };
            }

            // Delete the request
            await db.run('DELETE FROM friendships WHERE id = ?', [requestId]);

            logger.info(`Friend request ${requestId} rejected by user ${userId}`);
            return { success: true };

        } catch (error) {
            logger.error('Error rejecting friend request:', error);
            return { success: false, error: 'Failed to reject friend request' };
        }
    }

    async removeFriend(userId, friendId) {
        try {
            const result = await db.run(`
                DELETE FROM friendships 
                WHERE ((user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?))
                AND status = 'accepted'
            `, [userId, friendId, friendId, userId]);

            if (result.changes === 0) {
                return { success: false, error: 'Friendship not found' };
            }

            logger.info(`Friendship removed between users ${userId} and ${friendId}`);
            return { success: true };

        } catch (error) {
            logger.error('Error removing friend:', error);
            return { success: false, error: 'Failed to remove friend' };
        }
    }

    async getPendingRequests(userId) {
        try {
            // Get incoming friend requests
            const incomingRequests = await db.all(`
                SELECT 
                    f.id as request_id,
                    u.id as from_user_id,
                    u.friend_code,
                    u.nna_id,
                    f.created_at
                FROM friendships f
                JOIN users u ON f.user1_id = u.id
                WHERE f.user2_id = ? AND f.status = 'pending'
                ORDER BY f.created_at DESC
            `, [userId]);

            // Get outgoing friend requests
            const outgoingRequests = await db.all(`
                SELECT 
                    f.id as request_id,
                    u.id as to_user_id,
                    u.friend_code,
                    u.nna_id,
                    f.created_at
                FROM friendships f
                JOIN users u ON f.user2_id = u.id
                WHERE f.user1_id = ? AND f.status = 'pending'
                ORDER BY f.created_at DESC
            `, [userId]);

            return {
                incoming: incomingRequests,
                outgoing: outgoingRequests
            };

        } catch (error) {
            logger.error('Error getting pending requests:', error);
            throw error;
        }
    }

    async getFriendStatus(userId, targetFriendCode) {
        try {
            const targetUser = await db.get(
                'SELECT id FROM users WHERE friend_code = ?',
                [targetFriendCode]
            );

            if (!targetUser) {
                return { status: 'not_found' };
            }

            const friendship = await db.get(`
                SELECT status FROM friendships 
                WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
            `, [userId, targetUser.id, targetUser.id, userId]);

            if (!friendship) {
                return { status: 'none' };
            }

            return { status: friendship.status };

        } catch (error) {
            logger.error('Error getting friend status:', error);
            throw error;
        }
    }

    async searchUsersByFriendCode(friendCode) {
        try {
            const users = await db.all(`
                SELECT id, friend_code, nna_id, last_login
                FROM users 
                WHERE friend_code LIKE ?
                ORDER BY last_login DESC
                LIMIT 10
            `, [`%${friendCode}%`]);

            return users;
        } catch (error) {
            logger.error('Error searching users:', error);
            throw error;
        }
    }

    async getOnlineFriends(userId) {
        try {
            const onlineFriends = await db.all(`
                SELECT 
                    u.id,
                    u.friend_code,
                    u.nna_id,
                    u.last_login
                FROM friendships f
                JOIN users u ON (
                    (f.user1_id = ? AND f.user2_id = u.id) OR 
                    (f.user2_id = ? AND f.user1_id = u.id)
                )
                WHERE f.status = 'accepted' 
                AND u.id != ?
                AND u.last_login > datetime('now', '-5 minutes')
                ORDER BY u.last_login DESC
            `, [userId, userId, userId]);

            return onlineFriends;
        } catch (error) {
            logger.error('Error getting online friends:', error);
            throw error;
        }
    }
}

module.exports = new FriendsService();
