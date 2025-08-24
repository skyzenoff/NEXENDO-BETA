const db = require('../config/database');

class User {
    constructor(data) {
        this.id = data.id;
        this.consoleId = data.console_id;
        this.friendCode = data.friend_code;
        this.localFriendCodeSeed = data.local_friend_code_seed;
        this.nnaId = data.nna_id;
        this.principalId = data.principal_id;
        this.createdAt = data.created_at;
        this.lastLogin = data.last_login;
    }

    static async findById(id) {
        const userData = await db.get('SELECT * FROM users WHERE id = ?', [id]);
        return userData ? new User(userData) : null;
    }

    static async findByConsoleId(consoleId) {
        const userData = await db.get('SELECT * FROM users WHERE console_id = ?', [consoleId]);
        return userData ? new User(userData) : null;
    }

    static async findByFriendCode(friendCode) {
        const userData = await db.get('SELECT * FROM users WHERE friend_code = ?', [friendCode]);
        return userData ? new User(userData) : null;
    }

    static async create(userData) {
        const result = await db.run(`
            INSERT INTO users (console_id, friend_code, local_friend_code_seed, nna_id, principal_id, created_at, last_login)
            VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `, [
            userData.consoleId,
            userData.friendCode,
            userData.localFriendCodeSeed,
            userData.nnaId,
            userData.principalId
        ]);

        return this.findById(result.id);
    }

    async updateLastLogin() {
        await db.run('UPDATE users SET last_login = datetime("now") WHERE id = ?', [this.id]);
        this.lastLogin = new Date().toISOString();
    }

    async getFriends() {
        const friends = await db.all(`
            SELECT 
                u.id,
                u.friend_code,
                u.nna_id,
                u.last_login,
                f.created_at as friends_since
            FROM friendships f
            JOIN users u ON (
                (f.user1_id = ? AND f.user2_id = u.id) OR 
                (f.user2_id = ? AND f.user1_id = u.id)
            )
            WHERE f.status = 'accepted' AND u.id != ?
            ORDER BY u.last_login DESC
        `, [this.id, this.id, this.id]);

        return friends.map(friend => new User(friend));
    }

    async getFriendRequests() {
        const requests = await db.all(`
            SELECT 
                f.id as request_id,
                u.id,
                u.friend_code,
                u.nna_id,
                f.created_at
            FROM friendships f
            JOIN users u ON f.user1_id = u.id
            WHERE f.user2_id = ? AND f.status = 'pending'
            ORDER BY f.created_at DESC
        `, [this.id]);

        return requests.map(request => ({
            requestId: request.request_id,
            user: new User(request),
            createdAt: request.created_at
        }));
    }

    async sendFriendRequest(targetFriendCode) {
        const targetUser = await User.findByFriendCode(targetFriendCode);
        if (!targetUser) {
            throw new Error('Friend code not found');
        }

        if (targetUser.id === this.id) {
            throw new Error('Cannot add yourself as friend');
        }

        // Check if friendship already exists
        const existingFriendship = await db.get(`
            SELECT * FROM friendships 
            WHERE (user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?)
        `, [this.id, targetUser.id, targetUser.id, this.id]);

        if (existingFriendship) {
            if (existingFriendship.status === 'accepted') {
                throw new Error('Already friends');
            } else {
                throw new Error('Friend request already sent');
            }
        }

        await db.run(`
            INSERT INTO friendships (user1_id, user2_id, status, created_at)
            VALUES (?, ?, 'pending', datetime('now'))
        `, [this.id, targetUser.id]);

        return targetUser;
    }

    async acceptFriendRequest(requestId) {
        const request = await db.get(`
            SELECT * FROM friendships 
            WHERE id = ? AND user2_id = ? AND status = 'pending'
        `, [requestId, this.id]);

        if (!request) {
            throw new Error('Friend request not found');
        }

        await db.run(`
            UPDATE friendships 
            SET status = 'accepted', updated_at = datetime('now')
            WHERE id = ?
        `, [requestId]);

        return true;
    }

    async removeFriend(friendId) {
        const result = await db.run(`
            DELETE FROM friendships 
            WHERE ((user1_id = ? AND user2_id = ?) OR (user1_id = ? AND user2_id = ?))
            AND status = 'accepted'
        `, [this.id, friendId, friendId, this.id]);

        if (result.changes === 0) {
            throw new Error('Friendship not found');
        }

        return true;
    }

    isOnline() {
        if (!this.lastLogin) return false;
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        return new Date(this.lastLogin) > fiveMinutesAgo;
    }

    getStatus() {
        if (!this.lastLogin) return 'offline';
        
        const now = Date.now();
        const lastLogin = new Date(this.lastLogin).getTime();
        const fiveMinutes = 5 * 60 * 1000;
        const oneHour = 60 * 60 * 1000;
        
        if (now - lastLogin < fiveMinutes) return 'online';
        if (now - lastLogin < oneHour) return 'away';
        return 'offline';
    }

    toJSON() {
        return {
            id: this.id,
            consoleId: this.consoleId,
            friendCode: this.friendCode,
            nnaId: this.nnaId,
            principalId: this.principalId,
            createdAt: this.createdAt,
            lastLogin: this.lastLogin,
            status: this.getStatus()
        };
    }
}

module.exports = User;
