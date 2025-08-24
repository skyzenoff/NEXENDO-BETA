const express = require('express');
const path = require('path');
const router = express.Router();

// Serve main page
router.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Serve admin interface
router.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
});

// Health check endpoint
router.get('/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        timestamp: new Date().toISOString(),
        service: 'Nintendo 3DS Server'
    });
});

// Server info endpoint
router.get('/info', (req, res) => {
    res.json({
        name: 'Nintendo 3DS Emulation Server',
        version: '1.0.0',
        description: 'Compatible server for Nintendo 3DS consoles with Friend List and Mario Kart 7 support',
        features: [
            'Nintendo 3DS authentication',
            'Friend list management',
            'Mario Kart 7 online multiplayer',
            'Web administration interface'
        ],
        protocols: {
            udp: process.env.UDP_PORT || 60000,
            http: process.env.PORT || 5000
        },
        endpoints: {
            health: '/health',
            info: '/info',
            admin: '/admin',
            api: '/api'
        }
    });
});

module.exports = router;
