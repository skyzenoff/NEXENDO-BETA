// Nintendo 3DS protocol configuration and constants

module.exports = {
    // Network configuration
    PROTOCOL_VERSION: '1.0.0',
    MAX_PACKET_SIZE: 1400,
    HEARTBEAT_INTERVAL: 30000, // 30 seconds
    CLIENT_TIMEOUT: 300000, // 5 minutes
    
    // Game IDs
    GAME_IDS: {
        MARIO_KART_7: '0004000000030800',
        MARIO_KART_7_UPDATE: '0004000E00030800'
    },
    
    // Packet types
    PACKET_TYPES: {
        AUTH_REQUEST: 0x01,
        AUTH_RESPONSE: 0x02,
        AUTH_ERROR: 0x03,
        FRIEND_LIST_REQUEST: 0x10,
        FRIEND_LIST_RESPONSE: 0x11,
        FRIEND_REQUEST: 0x12,
        FRIEND_ACCEPT: 0x13,
        FRIEND_REMOVE: 0x14,
        MK7_LOBBY_JOIN: 0x20,
        MK7_LOBBY_RESPONSE: 0x21,
        MK7_LOBBY_LEAVE: 0x22,
        MK7_RACE_DATA: 0x23,
        MK7_RACE_RESULT: 0x24,
        HEARTBEAT: 0xF0,
        ERROR: 0xFF
    },
    
    // Error codes
    ERROR_CODES: {
        INVALID_CREDENTIALS: 1001,
        CONSOLE_BANNED: 1002,
        VERSION_MISMATCH: 1003,
        SERVER_FULL: 1004,
        GAME_NOT_SUPPORTED: 2001,
        LOBBY_FULL: 2002,
        LOBBY_NOT_FOUND: 2003,
        INVALID_PACKET: 3001,
        AUTHENTICATION_REQUIRED: 3002
    },
    
    // Mario Kart 7 specific
    MK7: {
        MAX_LOBBY_SIZE: 8,
        MAX_LOBBIES: 100,
        RACE_TIMEOUT: 300000, // 5 minutes
        LOBBY_TIMEOUT: 600000, // 10 minutes
        
        TRACKS: {
            // Nitro tracks
            'luigi_raceway': { id: 0x00, name: 'Luigi Raceway', cup: 'mushroom' },
            'moo_moo_meadows': { id: 0x01, name: 'Moo Moo Meadows', cup: 'mushroom' },
            'mushroom_gorge': { id: 0x02, name: 'Mushroom Gorge', cup: 'mushroom' },
            'toad_circuit': { id: 0x03, name: 'Toad Circuit', cup: 'mushroom' },
            
            // Retro tracks (examples)
            'coconut_mall': { id: 0x10, name: 'Coconut Mall', cup: 'shell' },
            'koopa_cape': { id: 0x11, name: 'Koopa Cape', cup: 'shell' },
            'maple_treeway': { id: 0x12, name: 'Maple Treeway', cup: 'shell' },
            'mushroom_gorge_wii': { id: 0x13, name: 'Mushroom Gorge (Wii)', cup: 'shell' }
        },
        
        CHARACTERS: {
            'mario': 0x00,
            'luigi': 0x01,
            'peach': 0x02,
            'yoshi': 0x03,
            'bowser': 0x04,
            'donkey_kong': 0x05,
            'toad': 0x06,
            'koopa_troopa': 0x07,
            'shy_guy': 0x08,
            'lakitu': 0x09,
            'metal_mario': 0x0A,
            'honey_queen': 0x0B,
            'wiggler': 0x0C,
            'rosalina': 0x0D,
            'mii': 0x0E
        }
    },
    
    // Security
    ENCRYPTION: {
        ALGORITHM: 'aes-256-gcm',
        KEY_LENGTH: 32,
        IV_LENGTH: 16,
        TAG_LENGTH: 16
    },
    
    // Rate limiting
    RATE_LIMITS: {
        AUTH_ATTEMPTS: {
            windowMs: 15 * 60 * 1000, // 15 minutes
            max: 5 // 5 attempts per window
        },
        API_REQUESTS: {
            windowMs: 1 * 60 * 1000, // 1 minute
            max: 100 // 100 requests per minute
        }
    }
};
