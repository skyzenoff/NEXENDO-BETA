const authService = require('../services/auth');
const logger = require('../utils/logger');

// Web authentication middleware
async function webAuthMiddleware(req, res, next) {
    try {
        const authHeader = req.headers.authorization;
        const sessionToken = req.headers['x-session-token'] || 
                           (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null);
        
        if (!sessionToken) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        
        const session = await authService.validateWebSession(sessionToken);
        
        if (!session) {
            return res.status(401).json({ error: 'Invalid or expired session' });
        }
        
        req.user = session;
        req.sessionToken = sessionToken;
        next();
    } catch (error) {
        logger.error('Web auth middleware error:', error);
        res.status(500).json({ error: 'Authentication error' });
    }
}

// Rate limiting middleware
function createRateLimiter(options) {
    const { windowMs, max, message } = options;
    const requests = new Map();
    
    return (req, res, next) => {
        const key = req.ip;
        const now = Date.now();
        
        // Clean up old entries
        for (const [ip, data] of requests) {
            if (now - data.resetTime > windowMs) {
                requests.delete(ip);
            }
        }
        
        if (!requests.has(key)) {
            requests.set(key, {
                count: 1,
                resetTime: now
            });
            return next();
        }
        
        const requestData = requests.get(key);
        
        if (now - requestData.resetTime > windowMs) {
            // Reset window
            requestData.count = 1;
            requestData.resetTime = now;
            return next();
        }
        
        if (requestData.count >= max) {
            return res.status(429).json({ 
                error: message || 'Too many requests',
                retryAfter: Math.ceil((windowMs - (now - requestData.resetTime)) / 1000)
            });
        }
        
        requestData.count++;
        next();
    };
}

// Admin role check middleware
function requireAdmin(req, res, next) {
    if (!req.user || req.user.username !== (process.env.ADMIN_USERNAME || 'admin')) {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
}

// CORS middleware for API
function corsMiddleware(req, res, next) {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Session-Token');
    
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    
    next();
}

// Request logging middleware
function requestLogger(req, res, next) {
    const start = Date.now();
    
    res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info(`${req.method} ${req.url} - ${res.statusCode} - ${duration}ms - ${req.ip}`);
    });
    
    next();
}

// Error handler middleware
function errorHandler(err, req, res, next) {
    logger.error('Request error:', {
        error: err.message,
        stack: err.stack,
        url: req.url,
        method: req.method,
        ip: req.ip,
        userAgent: req.get('User-Agent')
    });
    
    if (res.headersSent) {
        return next(err);
    }
    
    if (err.name === 'ValidationError') {
        return res.status(400).json({ error: err.message });
    }
    
    if (err.name === 'UnauthorizedError') {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    
    if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'File too large' });
    }
    
    res.status(500).json({ error: 'Internal server error' });
}

// Input validation middleware
function validateInput(schema) {
    return (req, res, next) => {
        const { error } = schema.validate(req.body);
        if (error) {
            return res.status(400).json({ 
                error: 'Invalid input', 
                details: error.details.map(d => d.message)
            });
        }
        next();
    };
}

// Security headers middleware
function securityHeaders(req, res, next) {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
        'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    next();
}

module.exports = {
    webAuth: webAuthMiddleware,
    rateLimiter: createRateLimiter,
    requireAdmin,
    cors: corsMiddleware,
    requestLogger,
    errorHandler,
    validateInput,
    securityHeaders
};
