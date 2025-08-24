const db = require('../config/database');

class GameSession {
    constructor(data) {
        this.id = data.id;
        this.userId = data.user_id;
        this.gameId = data.game_id;
        this.sessionData = typeof data.session_data === 'string' 
            ? JSON.parse(data.session_data) 
            : data.session_data;
        this.createdAt = data.created_at;
        this.updatedAt = data.updated_at;
    }

    static async findById(id) {
        const sessionData = await db.get('SELECT * FROM game_sessions WHERE id = ?', [id]);
        return sessionData ? new GameSession(sessionData) : null;
    }

    static async findByUserId(userId) {
        const sessionData = await db.get('SELECT * FROM game_sessions WHERE user_id = ?', [userId]);
        return sessionData ? new GameSession(sessionData) : null;
    }

    static async findByUserAndGame(userId, gameId) {
        const sessionData = await db.get(
            'SELECT * FROM game_sessions WHERE user_id = ? AND game_id = ?', 
            [userId, gameId]
        );
        return sessionData ? new GameSession(sessionData) : null;
    }

    static async create(userId, gameId, sessionData = {}) {
        const result = await db.run(`
            INSERT INTO game_sessions (user_id, game_id, session_data, created_at, updated_at)
            VALUES (?, ?, ?, datetime('now'), datetime('now'))
        `, [userId, gameId, JSON.stringify(sessionData)]);

        return this.findById(result.id);
    }

    static async getActiveSessionsByGame(gameId) {
        const sessions = await db.all(`
            SELECT gs.*, u.friend_code, u.nna_id, u.last_login
            FROM game_sessions gs
            JOIN users u ON gs.user_id = u.id
            WHERE gs.game_id = ?
            ORDER BY gs.updated_at DESC
        `, [gameId]);

        return sessions.map(s => new GameSession(s));
    }

    static async getSessionsForUser(userId, limit = 10) {
        const sessions = await db.all(`
            SELECT * FROM game_sessions
            WHERE user_id = ?
            ORDER BY updated_at DESC
            LIMIT ?
        `, [userId, limit]);

        return sessions.map(s => new GameSession(s));
    }

    async update(newSessionData) {
        this.sessionData = { ...this.sessionData, ...newSessionData };
        
        await db.run(`
            UPDATE game_sessions 
            SET session_data = ?, updated_at = datetime('now')
            WHERE id = ?
        `, [JSON.stringify(this.sessionData), this.id]);

        this.updatedAt = new Date().toISOString();
        return this;
    }

    async updateOrCreate(userId, gameId, sessionData) {
        const existing = await GameSession.findByUserAndGame(userId, gameId);
        
        if (existing) {
            return existing.update(sessionData);
        } else {
            return GameSession.create(userId, gameId, sessionData);
        }
    }

    async remove() {
        await db.run('DELETE FROM game_sessions WHERE id = ?', [this.id]);
        return true;
    }

    static async removeByUserId(userId) {
        const result = await db.run('DELETE FROM game_sessions WHERE user_id = ?', [userId]);
        return result.changes;
    }

    static async removeByUserAndGame(userId, gameId) {
        const result = await db.run(
            'DELETE FROM game_sessions WHERE user_id = ? AND game_id = ?', 
            [userId, gameId]
        );
        return result.changes;
    }

    // Mario Kart 7 specific methods
    getMK7LobbyId() {
        return this.gameId === 'mario_kart_7' ? this.sessionData.lobbyId : null;
    }

    getMK7Role() {
        return this.gameId === 'mario_kart_7' ? this.sessionData.role : null;
    }

    isMK7Host() {
        return this.getMK7Role() === 'host';
    }

    // Generic session data helpers
    getData(key, defaultValue = null) {
        return this.sessionData[key] || defaultValue;
    }

    setData(key, value) {
        this.sessionData[key] = value;
        return this.update({ [key]: value });
    }

    hasData(key) {
        return key in this.sessionData;
    }

    isActive() {
        // Consider session active if updated within last 10 minutes
        if (!this.updatedAt) return false;
        
        const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
        return new Date(this.updatedAt) > tenMinutesAgo;
    }

    getAge() {
        if (!this.createdAt) return 0;
        return Date.now() - new Date(this.createdAt).getTime();
    }

    getTimeSinceUpdate() {
        if (!this.updatedAt) return 0;
        return Date.now() - new Date(this.updatedAt).getTime();
    }

    static async cleanupInactive(maxAge = 24 * 60 * 60 * 1000) { // 24 hours default
        const result = await db.run(`
            DELETE FROM game_sessions 
            WHERE updated_at < datetime('now', '-' || ? || ' seconds')
        `, [Math.floor(maxAge / 1000)]);

        return result.changes;
    }

    toJSON() {
        return {
            id: this.id,
            userId: this.userId,
            gameId: this.gameId,
            sessionData: this.sessionData,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            isActive: this.isActive(),
            age: this.getAge(),
            timeSinceUpdate: this.getTimeSinceUpdate()
        };
    }
}

module.exports = GameSession;
