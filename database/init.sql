-- Nintendo 3DS Server Database Schema

-- Users table for 3DS consoles and their associated data
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    console_id TEXT UNIQUE NOT NULL,
    friend_code TEXT UNIQUE NOT NULL,
    local_friend_code_seed TEXT,
    nna_id INTEGER,
    principal_id INTEGER UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login TEXT,
    is_online BOOLEAN DEFAULT 0,
    current_game TEXT,
    presence_data TEXT
);

-- User sessions for authentication
CREATE TABLE IF NOT EXISTS user_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    session_token TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Web admin sessions
CREATE TABLE IF NOT EXISTS web_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    session_token TEXT UNIQUE NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Friend relationships
CREATE TABLE IF NOT EXISTS friendships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user1_id INTEGER NOT NULL,
    user2_id INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'accepted', 'blocked')) DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user1_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (user2_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user1_id, user2_id)
);

-- Game sessions (tracks which users are playing which games)
CREATE TABLE IF NOT EXISTS game_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    game_id TEXT NOT NULL,
    session_data TEXT, -- JSON data for game-specific information
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Mario Kart 7 race results
CREATE TABLE IF NOT EXISTS race_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lobby_id TEXT NOT NULL,
    track_id INTEGER NOT NULL,
    race_data TEXT NOT NULL, -- JSON data containing race results and player performance
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Mario Kart 7 player statistics
CREATE TABLE IF NOT EXISTS mk7_player_stats (
    user_id INTEGER PRIMARY KEY,
    races_played INTEGER DEFAULT 0,
    races_won INTEGER DEFAULT 0,
    races_finished INTEGER DEFAULT 0,
    best_time INTEGER, -- Best lap time in milliseconds
    total_time_played INTEGER DEFAULT 0, -- Total time in milliseconds
    rating INTEGER DEFAULT 1000,
    favorite_character INTEGER DEFAULT 0,
    favorite_kart INTEGER DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Track records for Mario Kart 7
CREATE TABLE IF NOT EXISTS mk7_track_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    track_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    lap_time INTEGER NOT NULL, -- Time in milliseconds
    race_time INTEGER NOT NULL, -- Total race time in milliseconds
    character_id INTEGER NOT NULL,
    kart_id INTEGER NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Banned consoles
CREATE TABLE IF NOT EXISTS banned_consoles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    console_id TEXT UNIQUE NOT NULL,
    reason TEXT,
    banned_at TEXT NOT NULL DEFAULT (datetime('now')),
    banned_until TEXT, -- NULL for permanent ban
    banned_by TEXT DEFAULT 'system'
);

-- Server events log
CREATE TABLE IF NOT EXISTS server_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    event_data TEXT, -- JSON data
    user_id INTEGER,
    console_id TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Indexes for better performance
CREATE INDEX IF NOT EXISTS idx_users_console_id ON users(console_id);
CREATE INDEX IF NOT EXISTS idx_users_friend_code ON users(friend_code);
CREATE INDEX IF NOT EXISTS idx_users_principal_id ON users(principal_id);
CREATE INDEX IF NOT EXISTS idx_users_last_login ON users(last_login);

CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_web_sessions_token ON web_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_web_sessions_expires ON web_sessions(expires_at);

CREATE INDEX IF NOT EXISTS idx_friendships_user1 ON friendships(user1_id);
CREATE INDEX IF NOT EXISTS idx_friendships_user2 ON friendships(user2_id);
CREATE INDEX IF NOT EXISTS idx_friendships_status ON friendships(status);

CREATE INDEX IF NOT EXISTS idx_game_sessions_user ON game_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_game_sessions_game ON game_sessions(game_id);
CREATE INDEX IF NOT EXISTS idx_game_sessions_updated ON game_sessions(updated_at);

CREATE INDEX IF NOT EXISTS idx_race_results_lobby ON race_results(lobby_id);
CREATE INDEX IF NOT EXISTS idx_race_results_track ON race_results(track_id);
CREATE INDEX IF NOT EXISTS idx_race_results_created ON race_results(created_at);

CREATE INDEX IF NOT EXISTS idx_mk7_track_records_track ON mk7_track_records(track_id);
CREATE INDEX IF NOT EXISTS idx_mk7_track_records_user ON mk7_track_records(user_id);
CREATE INDEX IF NOT EXISTS idx_mk7_track_records_time ON mk7_track_records(lap_time);

CREATE INDEX IF NOT EXISTS idx_banned_consoles_console_id ON banned_consoles(console_id);

CREATE INDEX IF NOT EXISTS idx_server_events_type ON server_events(event_type);
CREATE INDEX IF NOT EXISTS idx_server_events_user ON server_events(user_id);
CREATE INDEX IF NOT EXISTS idx_server_events_created ON server_events(created_at);

-- Views for commonly used queries

-- Online users view
CREATE VIEW IF NOT EXISTS v_online_users AS
SELECT 
    u.id,
    u.console_id,
    u.friend_code,
    u.nna_id,
    u.principal_id,
    u.current_game,
    u.last_login,
    gs.game_id,
    gs.session_data
FROM users u
LEFT JOIN game_sessions gs ON u.id = gs.user_id
WHERE u.last_login > datetime('now', '-5 minutes');

-- Friend relationships view
CREATE VIEW IF NOT EXISTS v_friend_relationships AS
SELECT 
    f.id,
    f.status,
    f.created_at,
    u1.id as user1_id,
    u1.friend_code as user1_friend_code,
    u1.nna_id as user1_nna_id,
    u2.id as user2_id,
    u2.friend_code as user2_friend_code,
    u2.nna_id as user2_nna_id,
    CASE 
        WHEN u1.last_login > datetime('now', '-5 minutes') THEN 'online'
        WHEN u1.last_login > datetime('now', '-1 hour') THEN 'away'
        ELSE 'offline'
    END as user1_status,
    CASE 
        WHEN u2.last_login > datetime('now', '-5 minutes') THEN 'online'
        WHEN u2.last_login > datetime('now', '-1 hour') THEN 'away'
        ELSE 'offline'
    END as user2_status
FROM friendships f
JOIN users u1 ON f.user1_id = u1.id
JOIN users u2 ON f.user2_id = u2.id;

-- Mario Kart 7 leaderboard view
CREATE VIEW IF NOT EXISTS v_mk7_leaderboard AS
SELECT 
    ms.user_id,
    u.friend_code,
    u.nna_id,
    ms.races_played,
    ms.races_won,
    ms.races_finished,
    ms.best_time,
    ms.rating,
    ROUND(CAST(ms.races_won AS FLOAT) / CAST(ms.races_played AS FLOAT) * 100, 2) as win_percentage,
    ROW_NUMBER() OVER (ORDER BY ms.rating DESC) as rank
FROM mk7_player_stats ms
JOIN users u ON ms.user_id = u.id
WHERE ms.races_played > 0
ORDER BY ms.rating DESC;

-- Active game sessions view
CREATE VIEW IF NOT EXISTS v_active_game_sessions AS
SELECT 
    gs.id,
    gs.user_id,
    gs.game_id,
    gs.session_data,
    gs.created_at,
    gs.updated_at,
    u.console_id,
    u.friend_code,
    u.nna_id,
    u.last_login
FROM game_sessions gs
JOIN users u ON gs.user_id = u.id
WHERE gs.updated_at > datetime('now', '-10 minutes')
ORDER BY gs.updated_at DESC;

-- Triggers for automatic updates

-- Update friendships updated_at on status change
CREATE TRIGGER IF NOT EXISTS update_friendship_timestamp 
AFTER UPDATE OF status ON friendships
BEGIN
    UPDATE friendships SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- Update game sessions updated_at on session_data change
CREATE TRIGGER IF NOT EXISTS update_game_session_timestamp 
AFTER UPDATE OF session_data ON game_sessions
BEGIN
    UPDATE game_sessions SET updated_at = datetime('now') WHERE id = NEW.id;
END;

-- Log friendship events
CREATE TRIGGER IF NOT EXISTS log_friendship_events
AFTER INSERT ON friendships
BEGIN
    INSERT INTO server_events (event_type, event_data, user_id)
    VALUES (
        'friendship_request_sent',
        json_object(
            'from_user_id', NEW.user1_id,
            'to_user_id', NEW.user2_id,
            'friendship_id', NEW.id
        ),
        NEW.user1_id
    );
END;

-- Log user logins
CREATE TRIGGER IF NOT EXISTS log_user_login
AFTER UPDATE OF last_login ON users
WHEN NEW.last_login != OLD.last_login
BEGIN
    INSERT INTO server_events (event_type, event_data, user_id, console_id)
    VALUES (
        'user_login',
        json_object(
            'previous_login', OLD.last_login,
            'new_login', NEW.last_login
        ),
        NEW.id,
        NEW.console_id
    );
END;

-- Clean up old sessions automatically
CREATE TRIGGER IF NOT EXISTS cleanup_expired_sessions
AFTER INSERT ON user_sessions
BEGIN
    DELETE FROM user_sessions WHERE expires_at < datetime('now');
    DELETE FROM web_sessions WHERE expires_at < datetime('now');
END;

-- Initial data

-- Insert default admin web session if needed (will be overridden by login)
INSERT OR IGNORE INTO web_sessions (username, session_token, expires_at)
VALUES ('admin', 'initial_token_replace_on_login', datetime('now', '+1 day'));

-- Insert sample tracks for Mario Kart 7 (metadata only, game logic handles the rest)
INSERT OR IGNORE INTO server_events (event_type, event_data) VALUES 
('server_initialized', json_object(
    'version', '1.0.0',
    'features', json_array(
        'friend_list',
        'mario_kart_7',
        'web_admin'
    ),
    'initialized_at', datetime('now')
));

-- Create a function to get server statistics
-- Note: SQLite doesn't have stored procedures, but we can use this as a template for API queries

-- Sample queries for common operations:

-- Get user's friends with online status:
-- SELECT * FROM v_friend_relationships WHERE user1_id = ? OR user2_id = ?;

-- Get Mario Kart 7 leaderboard:
-- SELECT * FROM v_mk7_leaderboard LIMIT 50;

-- Get active races:
-- SELECT * FROM v_active_game_sessions WHERE game_id = 'mario_kart_7';

-- Get user statistics:
-- SELECT 
--     COUNT(DISTINCT u.id) as total_users,
--     COUNT(DISTINCT CASE WHEN u.last_login > datetime('now', '-5 minutes') THEN u.id END) as online_users,
--     COUNT(DISTINCT f.id) as total_friendships,
--     COUNT(DISTINCT gs.id) as active_sessions
-- FROM users u
-- LEFT JOIN friendships f ON f.status = 'accepted'
-- LEFT JOIN game_sessions gs ON gs.updated_at > datetime('now', '-10 minutes');
