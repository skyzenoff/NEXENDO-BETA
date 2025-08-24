const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const config = require('../config/config');

class Database {
    constructor() {
        this.db = null;
        this.dbPath = config.DATABASE_PATH;
    }

    async initialize() {
        return new Promise((resolve, reject) => {
            this.db = new sqlite3.Database(this.dbPath, (err) => {
                if (err) {
                    reject(err);
                    return;
                }
                
                console.log('Connected to SQLite database');
                this.createTables()
                    .then(resolve)
                    .catch(reject);
            });
        });
    }

    async createTables() {
        const tables = [
            `CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                principalId INTEGER UNIQUE NOT NULL,
                username TEXT UNIQUE NOT NULL,
                passwordHash TEXT NOT NULL,
                salt TEXT NOT NULL,
                email TEXT,
                createdAt INTEGER NOT NULL,
                lastLogin INTEGER,
                isOnline BOOLEAN DEFAULT 0,
                presence TEXT,
                currentGame TEXT
            )`,
            
            `CREATE TABLE IF NOT EXISTS friendships (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                userPrincipalId INTEGER NOT NULL,
                friendPrincipalId INTEGER NOT NULL,
                createdAt INTEGER NOT NULL,
                FOREIGN KEY(userPrincipalId) REFERENCES users(principalId),
                FOREIGN KEY(friendPrincipalId) REFERENCES users(principalId),
                UNIQUE(userPrincipalId, friendPrincipalId)
            )`,
            
            `CREATE TABLE IF NOT EXISTS friend_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                fromPrincipalId INTEGER NOT NULL,
                toPrincipalId INTEGER NOT NULL,
                createdAt INTEGER NOT NULL,
                status TEXT DEFAULT 'pending',
                FOREIGN KEY(fromPrincipalId) REFERENCES users(principalId),
                FOREIGN KEY(toPrincipalId) REFERENCES users(principalId),
                UNIQUE(fromPrincipalId, toPrincipalId)
            )`,
            
            `CREATE TABLE IF NOT EXISTS mario_kart_races (
                id INTEGER PRIMARY KEY,
                lobbyId INTEGER,
                courseId INTEGER NOT NULL,
                gameMode INTEGER NOT NULL,
                startTime INTEGER NOT NULL,
                endTime INTEGER,
                status TEXT DEFAULT 'active',
                playersData TEXT NOT NULL
            )`,
            
            `CREATE TABLE IF NOT EXISTS mario_kart_stats (
                principalId INTEGER PRIMARY KEY,
                racesPlayed INTEGER DEFAULT 0,
                wins INTEGER DEFAULT 0,
                bestTime INTEGER,
                rating INTEGER DEFAULT 1000,
                FOREIGN KEY(principalId) REFERENCES users(principalId)
            )`,
            
            `CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(userPrincipalId)`,
            `CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships(friendPrincipalId)`,
            `CREATE INDEX IF NOT EXISTS idx_friend_requests_to ON friend_requests(toPrincipalId)`,
            `CREATE INDEX IF NOT EXISTS idx_friend_requests_from ON friend_requests(fromPrincipalId)`,
            `CREATE INDEX IF NOT EXISTS idx_users_principal ON users(principalId)`
        ];

        for (const sql of tables) {
            await this.run(sql);
        }
    }

    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) reject(err);
                else resolve(this);
            });
        });
    }

    get(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) reject(err);
                else resolve(row);
            });
        });
    }

    all(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else resolve(rows);
            });
        });
    }

    // User management methods
    async createUser(userData) {
        const sql = `INSERT INTO users (principalId, username, passwordHash, salt, email, createdAt)
                     VALUES (?, ?, ?, ?, ?, ?)`;
        const result = await this.run(sql, [
            userData.principalId,
            userData.username,
            userData.passwordHash,
            userData.salt,
            userData.email,
            userData.createdAt
        ]);
        return result.lastID;
    }

    async getUserByUsername(username) {
        const sql = `SELECT * FROM users WHERE username = ?`;
        return await this.get(sql, [username]);
    }

    async getUserByPrincipalId(principalId) {
        const sql = `SELECT * FROM users WHERE principalId = ?`;
        return await this.get(sql, [principalId]);
    }

    async updateUserLastLogin(userId, timestamp) {
        const sql = `UPDATE users SET lastLogin = ? WHERE id = ?`;
        return await this.run(sql, [timestamp, userId]);
    }

    async updateUserOnlineStatus(userId, isOnline) {
        const sql = `UPDATE users SET isOnline = ? WHERE id = ?`;
        return await this.run(sql, [isOnline ? 1 : 0, userId]);
    }

    async updateUser(userId, updates) {
        const fields = Object.keys(updates);
        const values = Object.values(updates);
        const setClause = fields.map(field => `${field} = ?`).join(', ');
        
        const sql = `UPDATE users SET ${setClause} WHERE id = ?`;
        return await this.run(sql, [...values, userId]);
    }

    async updateUserPresence(principalId, presenceData) {
        const sql = `UPDATE users SET presence = ?, currentGame = ? WHERE principalId = ?`;
        return await this.run(sql, [
            JSON.stringify(presenceData),
            presenceData.currentGame,
            principalId
        ]);
    }

    // Friend management methods
    async addFriendship(userPrincipalId, friendPrincipalId) {
        const sql = `INSERT OR IGNORE INTO friendships (userPrincipalId, friendPrincipalId, createdAt)
                     VALUES (?, ?, ?)`;
        return await this.run(sql, [userPrincipalId, friendPrincipalId, Date.now()]);
    }

    async removeFriendship(userPrincipalId, friendPrincipalId) {
        const sql = `DELETE FROM friendships WHERE userPrincipalId = ? AND friendPrincipalId = ?`;
        return await this.run(sql, [userPrincipalId, friendPrincipalId]);
    }

    async getFriendship(userPrincipalId, friendPrincipalId) {
        const sql = `SELECT * FROM friendships WHERE userPrincipalId = ? AND friendPrincipalId = ?`;
        return await this.get(sql, [userPrincipalId, friendPrincipalId]);
    }

    async getFriends(principalId) {
        const sql = `SELECT u.principalId, u.username, u.isOnline, u.lastLogin, u.currentGame, u.presence
                     FROM friendships f
                     JOIN users u ON f.friendPrincipalId = u.principalId
                     WHERE f.userPrincipalId = ?
                     ORDER BY u.isOnline DESC, u.username ASC`;
        return await this.all(sql, [principalId]);
    }

    async getFriendCount(principalId) {
        const sql = `SELECT COUNT(*) as count FROM friendships WHERE userPrincipalId = ?`;
        const result = await this.get(sql, [principalId]);
        return result ? result.count : 0;
    }

    async getFriendPrincipalIds(principalId) {
        const sql = `SELECT friendPrincipalId FROM friendships WHERE userPrincipalId = ?`;
        const results = await this.all(sql, [principalId]);
        return results.map(r => r.friendPrincipalId);
    }

    // Friend request methods
    async createFriendRequest(fromPrincipalId, toPrincipalId) {
        const sql = `INSERT INTO friend_requests (fromPrincipalId, toPrincipalId, createdAt)
                     VALUES (?, ?, ?)`;
        return await this.run(sql, [fromPrincipalId, toPrincipalId, Date.now()]);
    }

    async getFriendRequest(fromPrincipalId, toPrincipalId) {
        const sql = `SELECT * FROM friend_requests WHERE fromPrincipalId = ? AND toPrincipalId = ? AND status = 'pending'`;
        return await this.get(sql, [fromPrincipalId, toPrincipalId]);
    }

    async removeFriendRequest(fromPrincipalId, toPrincipalId) {
        const sql = `DELETE FROM friend_requests WHERE fromPrincipalId = ? AND toPrincipalId = ?`;
        return await this.run(sql, [fromPrincipalId, toPrincipalId]);
    }

    async getFriendRequestsForUser(principalId) {
        const sql = `SELECT fr.*, u.username as fromUsername
                     FROM friend_requests fr
                     JOIN users u ON fr.fromPrincipalId = u.principalId
                     WHERE fr.toPrincipalId = ? AND fr.status = 'pending'
                     ORDER BY fr.createdAt DESC`;
        return await this.all(sql, [principalId]);
    }

    // Mario Kart 7 methods
    async createRace(raceData) {
        const sql = `INSERT INTO mario_kart_races (id, lobbyId, courseId, gameMode, startTime, playersData)
                     VALUES (?, ?, ?, ?, ?, ?)`;
        return await this.run(sql, [
            raceData.id,
            raceData.lobbyId,
            raceData.courseId,
            raceData.gameMode,
            raceData.startTime,
            JSON.stringify(raceData.players)
        ]);
    }

    async updateRaceResults(raceId, players) {
        const sql = `UPDATE mario_kart_races SET playersData = ?, endTime = ?, status = 'completed' WHERE id = ?`;
        return await this.run(sql, [JSON.stringify(players), Date.now(), raceId]);
    }

    async getRaceResults(raceId) {
        const sql = `SELECT * FROM mario_kart_races WHERE id = ?`;
        const race = await this.get(sql, [raceId]);
        if (race) {
            race.players = JSON.parse(race.playersData);
        }
        return race;
    }

    async getPlayerStats(principalId) {
        const sql = `SELECT * FROM mario_kart_stats WHERE principalId = ?`;
        let stats = await this.get(sql, [principalId]);
        
        if (!stats) {
            // Create default stats
            await this.run(`INSERT INTO mario_kart_stats (principalId) VALUES (?)`, [principalId]);
            stats = await this.get(sql, [principalId]);
        }
        
        return stats;
    }

    async updatePlayerStats(principalId, stats) {
        const sql = `UPDATE mario_kart_stats 
                     SET racesPlayed = ?, wins = ?, rating = ? 
                     WHERE principalId = ?`;
        return await this.run(sql, [stats.racesPlayed, stats.wins, stats.rating, principalId]);
    }

    async close() {
        return new Promise((resolve) => {
            if (this.db) {
                this.db.close((err) => {
                    if (err) console.error('Error closing database:', err);
                    else console.log('Database connection closed');
                    resolve();
                });
            } else {
                resolve();
            }
        });
    }
}

module.exports = Database;
