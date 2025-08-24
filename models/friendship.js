const db = require('../config/database');

class Friendship {
    constructor(data) {
        this.id = data.id;
        this.user1Id = data.user1_id;
        this.user2Id = data.user2_id;
        this.status = data.status; // 'pending', 'accepted', 'blocked'
        this.createdAt = data.created_at;
        this.updatedAt = data.updated_at;
    }

    static async findById(id) {
        const friendshipData = await db.get('SELECT * FROM friendships WHERE id = ?', [id]);
        return friendshipData ? new Friendship(friendshipData) : null;
    }

    static async findBetweenUsers(user1Id, user2Id) {
        const friendshipData = await db.get(`
            SELECT * FROM friendships 
            WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
        `, [user1Id, user2Id, user2Id, user1Id]);
        
        return friendshipData ? new Friendship(friendshipData) : null;
    }

    static async create(user1Id, user2Id, status = 'pending') {
        // Check if friendship already exists
        const existing = await this.findBetweenUsers(user1Id, user2Id);
        if (existing) {
            throw new Error('Friendship already exists');
        }

        const result = await db.run(`
            INSERT INTO friendships (user1_id, user2_id, status, created_at, updated_at)
            VALUES (?, ?, ?, datetime('now'), datetime('now'))
        `, [user1Id, user2Id, status]);

        return this.findById(result.id);
    }

    static async getPendingRequestsForUser(userId) {
        const friendships = await db.all(`
            SELECT f.*, u.friend_code, u.nna_id 
            FROM friendships f
            JOIN users u ON f.user1_id = u.id
            WHERE f.user2_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
        `, [userId]);

        return friendships.map(f => new Friendship(f));
    }

    static async getSentRequestsForUser(userId) {
        const friendships = await db.all(`
            SELECT f.*, u.friend_code, u.nna_id 
            FROM friendships f
            JOIN users u ON f.user2_id = u.id
            WHERE f.user1_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
        `, [userId]);

        return friendships.map(f => new Friendship(f));
    }

    static async getFriendsForUser(userId) {
        const friendships = await db.all(`
            SELECT 
                f.*,
                CASE 
                    WHEN f.user1_id = ? THEN u2.id
                    ELSE u1.id
                END as friend_id,
                CASE 
                    WHEN f.user1_id = ? THEN u2.friend_code
                    ELSE u1.friend_code
                END as friend_code,
                CASE 
                    WHEN f.user1_id = ? THEN u2.nna_id
                    ELSE u1.nna_id
                END as friend_nna_id,
                CASE 
                    WHEN f.user1_id = ? THEN u2.last_login
                    ELSE u1.last_login
                END as friend_last_login
            FROM friendships f
            JOIN users u1 ON f.user1_id = u1.id
            JOIN users u2 ON f.user2_id = u2.id
            WHERE (f.user1_id = ? OR f.user2_id = ?) AND f.status = 'accepted'
            ORDER BY friend_last_login DESC
        `, [userId, userId, userId, userId, userId, userId]);

        return friendships.map(f => ({
            friendship: new Friendship(f),
            friendId: f.friend_id,
            friendCode: f.friend_code,
            nnaId: f.friend_nna_id,
            lastLogin: f.friend_last_login
        }));
    }

    async accept() {
        if (this.status !== 'pending') {
            throw new Error('Can only accept pending friend requests');
        }

        await db.run(`
            UPDATE friendships 
            SET status = 'accepted', updated_at = datetime('now')
            WHERE id = ?
        `, [this.id]);

        this.status = 'accepted';
        this.updatedAt = new Date().toISOString();
        return this;
    }

    async reject() {
        if (this.status !== 'pending') {
            throw new Error('Can only reject pending friend requests');
        }

        await db.run('DELETE FROM friendships WHERE id = ?', [this.id]);
        return true;
    }

    async block() {
        await db.run(`
            UPDATE friendships 
            SET status = 'blocked', updated_at = datetime('now')
            WHERE id = ?
        `, [this.id]);

        this.status = 'blocked';
        this.updatedAt = new Date().toISOString();
        return this;
    }

    async remove() {
        await db.run('DELETE FROM friendships WHERE id = ?', [this.id]);
        return true;
    }

    getOtherUserId(currentUserId) {
        return this.user1Id === currentUserId ? this.user2Id : this.user1Id;
    }

    isInitiatedBy(userId) {
        return this.user1Id === userId;
    }

    toJSON() {
        return {
            id: this.id,
            user1Id: this.user1Id,
            user2Id: this.user2Id,
            status: this.status,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt
        };
    }
}

module.exports = Friendship;
