const fs = require('fs');
const path = require('path');
const config = require('../config/config');

class Logger {
    constructor() {
        this.logLevel = this.getLogLevel(config.LOG_LEVEL);
        this.logFile = config.LOG_FILE;
        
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

    // Log rotation (simple implementation)
    rotateLogIfNeeded() {
        try {
            const stats = fs.statSync(this.logFile);
            const maxSize = 50 * 1024 * 1024; // 50MB
            
            if (stats.size > maxSize) {
                const backupFile = `${this.logFile}.${Date.now()}.bak`;
                fs.renameSync(this.logFile, backupFile);
                this.info('Log file rotated', { backup: backupFile });
                
                // Clean up old backup files (keep only 5)
                this.cleanupOldLogs();
            }
        } catch (err) {
            // If log file doesn't exist yet, that's fine
            if (err.code !== 'ENOENT') {
                console.error('Error checking log file size:', err.message);
            }
        }
    }

    cleanupOldLogs() {
        try {
            const logDir = path.dirname(this.logFile);
            const logBasename = path.basename(this.logFile);
            
            const files = fs.readdirSync(logDir)
                .filter(file => file.startsWith(logBasename) && file.endsWith('.bak'))
                .map(file => ({
                    name: file,
                    path: path.join(logDir, file),
                    time: fs.statSync(path.join(logDir, file)).mtime
                }))
                .sort((a, b) => b.time - a.time);
            
            // Keep only the 5 most recent backup files
            const filesToDelete = files.slice(5);
            
            for (const file of filesToDelete) {
                fs.unlinkSync(file.path);
                this.debug('Deleted old log file:', file.name);
            }
        } catch (err) {
            this.error('Error cleaning up old log files:', err.message);
        }
    }
}

module.exports = Logger;
