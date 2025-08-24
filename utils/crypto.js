const crypto = require('crypto');
const logger = require('./logger');

class CryptoUtils {
    constructor() {
        this.algorithm = 'aes-256-gcm';
        this.keyLength = 32;
        this.ivLength = 16;
        this.tagLength = 16;
    }

    // Generate a random encryption key
    generateKey() {
        return crypto.randomBytes(this.keyLength);
    }

    // Generate a random IV
    generateIV() {
        return crypto.randomBytes(this.ivLength);
    }

    // Encrypt data with AES-256-GCM
    encrypt(data, key, additionalData = null) {
        try {
            const iv = this.generateIV();
            const cipher = crypto.createCipher(this.algorithm, key, { ivLength: this.ivLength });
            
            if (additionalData) {
                cipher.setAAD(additionalData);
            }
            
            let encrypted = cipher.update(data);
            encrypted = Buffer.concat([encrypted, cipher.final()]);
            
            const tag = cipher.getAuthTag();
            
            // Return IV + encrypted data + auth tag
            return Buffer.concat([iv, encrypted, tag]);
            
        } catch (error) {
            logger.error('Encryption error:', error);
            throw new Error('Encryption failed');
        }
    }

    // Decrypt data with AES-256-GCM
    decrypt(encryptedData, key, additionalData = null) {
        try {
            if (encryptedData.length < this.ivLength + this.tagLength) {
                throw new Error('Invalid encrypted data length');
            }
            
            const iv = encryptedData.slice(0, this.ivLength);
            const tag = encryptedData.slice(-this.tagLength);
            const encrypted = encryptedData.slice(this.ivLength, -this.tagLength);
            
            const decipher = crypto.createDecipher(this.algorithm, key, { ivLength: this.ivLength });
            decipher.setAuthTag(tag);
            
            if (additionalData) {
                decipher.setAAD(additionalData);
            }
            
            let decrypted = decipher.update(encrypted);
            decrypted = Buffer.concat([decrypted, decipher.final()]);
            
            return decrypted;
            
        } catch (error) {
            logger.error('Decryption error:', error);
            throw new Error('Decryption failed');
        }
    }

    // Nintendo-specific friend code generation
    generateFriendCode() {
        // Generate a 12-digit friend code in format: XXXX-XXXX-XXXX
        const randomBytes = crypto.randomBytes(6);
        let friendCode = '';
        
        for (let i = 0; i < 6; i++) {
            friendCode += randomBytes[i].toString(16).padStart(2, '0');
        }
        
        // Convert to 12 digits and format
        const digits = parseInt(friendCode, 16).toString().padStart(12, '0');
        return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
    }

    // Generate console ID (16 bytes)
    generateConsoleId() {
        return crypto.randomBytes(16).toString('hex');
    }

    // Generate Principal ID (Nintendo user ID)
    generatePrincipalId() {
        // Generate a 32-bit unsigned integer for Principal ID
        return crypto.randomBytes(4).readUInt32BE(0);
    }

    // Hash password with salt
    hashPassword(password, salt = null) {
        try {
            if (!salt) {
                salt = crypto.randomBytes(16);
            } else if (typeof salt === 'string') {
                salt = Buffer.from(salt, 'hex');
            }
            
            const hash = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256');
            
            return {
                hash: hash.toString('hex'),
                salt: salt.toString('hex')
            };
        } catch (error) {
            logger.error('Password hashing error:', error);
            throw new Error('Password hashing failed');
        }
    }

    // Verify password against hash
    verifyPassword(password, hash, salt) {
        try {
            const computedHash = this.hashPassword(password, salt);
            return computedHash.hash === hash;
        } catch (error) {
            logger.error('Password verification error:', error);
            return false;
        }
    }

    // Generate secure session token
    generateSessionToken(userId, consoleId) {
        try {
            const timestamp = Date.now();
            const randomData = crypto.randomBytes(16);
            const data = Buffer.concat([
                Buffer.from(userId.toString()),
                Buffer.from(consoleId),
                Buffer.from(timestamp.toString()),
                randomData
            ]);
            
            return crypto.createHash('sha256').update(data).digest('hex');
        } catch (error) {
            logger.error('Session token generation error:', error);
            throw new Error('Session token generation failed');
        }
    }

    // Nintendo 3DS checksum calculation
    calculateChecksum(data) {
        try {
            let checksum = 0;
            
            for (let i = 0; i < data.length; i++) {
                checksum = (checksum + data[i]) & 0xFFFFFFFF;
                checksum = ((checksum << 1) | (checksum >>> 31)) & 0xFFFFFFFF;
            }
            
            return checksum;
        } catch (error) {
            logger.error('Checksum calculation error:', error);
            throw new Error('Checksum calculation failed');
        }
    }

    // CRC32 calculation for packet validation
    calculateCRC32(data) {
        try {
            const crcTable = this.getCRC32Table();
            let crc = 0xFFFFFFFF;
            
            for (let i = 0; i < data.length; i++) {
                crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 0xFF];
            }
            
            return (crc ^ 0xFFFFFFFF) >>> 0;
        } catch (error) {
            logger.error('CRC32 calculation error:', error);
            throw new Error('CRC32 calculation failed');
        }
    }

    // Get CRC32 table (cached)
    getCRC32Table() {
        if (!this.crcTable) {
            this.crcTable = [];
            for (let i = 0; i < 256; i++) {
                let crc = i;
                for (let j = 0; j < 8; j++) {
                    crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
                }
                this.crcTable[i] = crc;
            }
        }
        return this.crcTable;
    }

    // HMAC generation for message authentication
    generateHMAC(data, key, algorithm = 'sha256') {
        try {
            return crypto.createHmac(algorithm, key).update(data).digest('hex');
        } catch (error) {
            logger.error('HMAC generation error:', error);
            throw new Error('HMAC generation failed');
        }
    }

    // Verify HMAC
    verifyHMAC(data, key, expectedHmac, algorithm = 'sha256') {
        try {
            const computedHmac = this.generateHMAC(data, key, algorithm);
            return crypto.timingSafeEqual(
                Buffer.from(computedHmac, 'hex'),
                Buffer.from(expectedHmac, 'hex')
            );
        } catch (error) {
            logger.error('HMAC verification error:', error);
            return false;
        }
    }

    // Nintendo-specific encryption for network packets
    encryptNintendoPacket(data, sessionKey) {
        try {
            // Add timestamp to prevent replay attacks
            const timestamp = Buffer.alloc(8);
            timestamp.writeBigUInt64BE(BigInt(Date.now()));
            
            const packetData = Buffer.concat([timestamp, data]);
            
            // Encrypt with session key
            return this.encrypt(packetData, sessionKey);
        } catch (error) {
            logger.error('Nintendo packet encryption error:', error);
            throw new Error('Nintendo packet encryption failed');
        }
    }

    // Decrypt Nintendo network packet
    decryptNintendoPacket(encryptedData, sessionKey) {
        try {
            const decryptedData = this.decrypt(encryptedData, sessionKey);
            
            // Extract timestamp and validate (prevent replay attacks)
            const timestamp = decryptedData.readBigUInt64BE(0);
            const now = BigInt(Date.now());
            const fiveMinutes = BigInt(5 * 60 * 1000);
            
            if (now - timestamp > fiveMinutes) {
                throw new Error('Packet timestamp too old');
            }
            
            return decryptedData.slice(8); // Return data without timestamp
        } catch (error) {
            logger.error('Nintendo packet decryption error:', error);
            throw new Error('Nintendo packet decryption failed');
        }
    }

    // Generate random game session ID
    generateGameSessionId() {
        return crypto.randomBytes(8).toString('hex');
    }

    // Validate friend code format
    validateFriendCode(friendCode) {
        if (typeof friendCode !== 'string') return false;
        
        // Remove dashes and check if it's 12 digits
        const cleaned = friendCode.replace(/-/g, '');
        return /^\d{12}$/.test(cleaned);
    }

    // Convert friend code to different formats
    formatFriendCode(friendCode, format = 'dashed') {
        if (!this.validateFriendCode(friendCode)) {
            throw new Error('Invalid friend code');
        }
        
        const cleaned = friendCode.replace(/-/g, '');
        
        switch (format) {
            case 'dashed':
                return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}-${cleaned.slice(8, 12)}`;
            case 'clean':
                return cleaned;
            case 'spaced':
                return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 8)} ${cleaned.slice(8, 12)}`;
            default:
                return cleaned;
        }
    }

    // Secure random number generation
    randomInt(min, max) {
        if (min >= max) {
            throw new Error('Invalid range: min must be less than max');
        }
        
        const range = max - min;
        const bytesNeeded = Math.ceil(Math.log2(range) / 8);
        const maxValue = Math.pow(256, bytesNeeded);
        const threshold = maxValue - (maxValue % range);
        
        let randomValue;
        do {
            randomValue = crypto.randomBytes(bytesNeeded).readUIntBE(0, bytesNeeded);
        } while (randomValue >= threshold);
        
        return min + (randomValue % range);
    }
}

module.exports = new CryptoUtils();
