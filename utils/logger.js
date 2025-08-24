const fs = require('fs');
const path = require('path');

class Logger {
    constructor() {
        this.logLevel = this.getLogLevel(process.env.LOG_LEVEL || 'info');
        this.logFile = process.env.LOG_FILE || './server.log';
        
        // Ensure log directory exists
        const logDir = path.dirname(this.logFile);
        if (!fs.existsSync(logDir)) {
            fs.mkdirSync(logDir, { recursive: true });
        }
    }

    getLogLevel(level) {
        const levels = {
            'error': 0,
            'warn': 1,
            'info': 2,
            'debug': 3
        };
        return levels[level.toLowerCase()] || levels['info'];
    }

    formatMessage(level, message, ...args) {
        const timestamp = new Date().toISOString();
        const formattedArgs = args.map(arg => 
            typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)
        ).join(' ');
        
        const fullMessage = `[${timestamp}] ${level.toUpperCase()}: ${message}`;
        return formattedArgs ? `${fullMessage} ${formattedArgs}` : fullMessage;
    }

    log(level, levelNum, message, ...args) {
        if (levelNum <= this.logLevel) {
            const formattedMessage = this.formatMessage(level, message, ...args);
            
            // Console output with colors
            const colors = {
                error: '\x1b[31m', // Red
                warn: '\x1b[33m',  // Yellow
                info: '\x1b[36m',  // Cyan
                debug: '\x1b[90m'  // Gray
            };
            
            const reset = '\x1b[0m';
            const coloredMessage = `${colors[level] || ''}${formattedMessage}${reset}`;
            
            console.log(coloredMessage);
            
            // File output (without colors)
            try {
                fs.appendFileSync(this.logFile, formattedMessage + '\n');
            } catch (err) {
                console.error('Failed to write to log file:', err.message);
            }
        }
    }

    error(message, ...args) {
        this.log('error', 0, message, ...args);
    }

    warn(message, ...args) {
        this.log('warn', 1, message, ...args);
    }

    info(message, ...args) {
        this.log('info', 2, message, ...args);
    }

    debug(message, ...args) {
        this.log('debug', 3, message, ...args);
    }

    // Special methods for different types of events
    connectionEvent(type, details) {
        this.info(`CONNECTION ${type.toUpperCase()}:`, details);
    }

    protocolEvent(protocol, method, details) {
        this.debug(`PROTOCOL [${protocol}] ${method}:`, details);
    }

    gameEvent(game, event, details) {
        this.info(`GAME [${game}] ${event}:`, details);
    }

    securityEvent(type, details) {
        this.warn(`SECURITY ${type.toUpperCase()}:`, details);
    }

    performanceEvent(operation, duration, details = {}) {
        this.debug(`PERFORMANCE ${operation}: ${duration}ms`, details);
    }
}

module.exports = new Logger();
