module.exports = {
    // Server ports
    NEX_PORT: parseInt(process.env.NEX_PORT) || 60000,
    WEB_PORT: parseInt(process.env.WEB_PORT) || 5000,
    
    // Database configuration
    DATABASE_PATH: process.env.DATABASE_PATH || './nintendo3ds.db',
    
    // Nintendo Network configuration
    NINTENDO_NETWORK_VERSION: '3.4.0',
    NEX_VERSION: '3.5.0',
    
    // Server identification
    SERVER_NAME: process.env.SERVER_NAME || 'Nintendo3DS-Emulation-Server',
    SERVER_DESCRIPTION: 'Open source Nintendo 3DS emulation server',
    
    // Security settings
    ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || 'default_encryption_key_change_me',
    
    // Logging
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    LOG_FILE: process.env.LOG_FILE || './server.log',
    
    // Mario Kart 7 specific settings
    MARIO_KART_7: {
        MAX_PLAYERS_PER_RACE: 8,
        RACE_TIMEOUT: 300000, // 5 minutes
        LOBBY_TIMEOUT: 120000  // 2 minutes
    },
    
    // Friend list limits
    MAX_FRIENDS: 100,
    
    // Rate limiting
    RATE_LIMIT: {
        WINDOW_MS: 15 * 60 * 1000, // 15 minutes
        MAX_REQUESTS: 100
    }
};
