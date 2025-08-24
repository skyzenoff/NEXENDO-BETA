const crypto = require('crypto');

class AccountManager {
    constructor(database, logger) {
        this.database = database;
        this.logger = logger;
    }

    async handleRMC(methodId, payload) {
        try {
            switch (methodId) {
                case 1: // CreateAccount
                    return await this.createAccount(payload);
                case 2: // DeleteAccount
                    return await this.deleteAccount(payload);
                case 3: // Login
                    return await this.login(payload);
                case 4: // GetUserData
                    return await this.getUserData(payload);
                case 5: // UpdateUserData
                    return await this.updateUserData(payload);
                default:
                    this.logger.warn(`Unknown account management method: ${methodId}`);
                    return this.createErrorResponse(0x80010002); // Invalid method
            }
        } catch (error) {
            this.logger.error('Error handling account RMC:', error);
            return this.createErrorResponse(0x80010001); // General error
        }
    }

    async createAccount(payload) {
        try {
            if (payload.length < 32) {
                return this.createErrorResponse(0x80010003); // Invalid parameters
            }

            // Parse account creation data
            const username = this.readString(payload, 0);
            const password = this.readString(payload, username.length + 4);
            const email = this.readString(payload, username.length + password.length + 8);

            this.logger.info(`Creating account for user: ${username}`);

            // Check if username already exists
            const existingUser = await this.database.getUserByUsername(username);
            if (existingUser) {
                return this.createErrorResponse(0x80010004); // User already exists
            }

            // Hash password
            const salt = crypto.randomBytes(16);
            const hashedPassword = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256');

            // Generate Principal ID (Nintendo's user ID format)
            const principalId = this.generatePrincipalId();

            // Create user in database
            const userId = await this.database.createUser({
                principalId,
                username,
                passwordHash: hashedPassword.toString('hex'),
                salt: salt.toString('hex'),
                email,
                createdAt: Date.now(),
                lastLogin: null,
                isOnline: false
            });

            this.logger.info(`Account created successfully - ID: ${userId}, Principal: ${principalId}`);

            // Return success response with Principal ID
            const response = Buffer.alloc(8);
            response.writeUInt32LE(0, 0); // Success code
            response.writeUInt32LE(principalId, 4); // Principal ID
            return response;

        } catch (error) {
            this.logger.error('Error creating account:', error);
            return this.createErrorResponse(0x80010001);
        }
    }

    async login(payload) {
        try {
            if (payload.length < 16) {
                return this.createErrorResponse(0x80010003);
            }

            const username = this.readString(payload, 0);
            const password = this.readString(payload, username.length + 4);

            this.logger.info(`Login attempt for user: ${username}`);

            // Get user from database
            const user = await this.database.getUserByUsername(username);
            if (!user) {
                return this.createErrorResponse(0x80010005); // User not found
            }

            // Verify password
            const salt = Buffer.from(user.salt, 'hex');
            const hashedPassword = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256');
            
            if (hashedPassword.toString('hex') !== user.passwordHash) {
                return this.createErrorResponse(0x80010006); // Invalid password
            }

            // Update user status
            await this.database.updateUserLastLogin(user.id, Date.now());
            await this.database.updateUserOnlineStatus(user.id, true);

            this.logger.info(`User logged in successfully: ${username} (${user.principalId})`);

            // Create authentication token
            const token = this.generateAuthToken(user.principalId);

            // Return login response
            const response = Buffer.alloc(12 + token.length);
            response.writeUInt32LE(0, 0); // Success code
            response.writeUInt32LE(user.principalId, 4); // Principal ID
            response.writeUInt32LE(token.length, 8); // Token length
            Buffer.from(token, 'hex').copy(response, 12); // Auth token

            return response;

        } catch (error) {
            this.logger.error('Error during login:', error);
            return this.createErrorResponse(0x80010001);
        }
    }

    async getUserData(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80010003);
            }

            const principalId = payload.readUInt32LE(0);
            
            const user = await this.database.getUserByPrincipalId(principalId);
            if (!user) {
                return this.createErrorResponse(0x80010005);
            }

            // Create user data response
            const userData = {
                principalId: user.principalId,
                username: user.username,
                email: user.email,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin,
                isOnline: user.isOnline
            };

            const userDataJson = JSON.stringify(userData);
            const response = Buffer.alloc(4 + userDataJson.length);
            response.writeUInt32LE(0, 0); // Success code
            Buffer.from(userDataJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error getting user data:', error);
            return this.createErrorResponse(0x80010001);
        }
    }

    async updateUserData(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80010003);
            }

            const principalId = payload.readUInt32LE(0);
            const dataLength = payload.readUInt32LE(4);
            const userData = JSON.parse(payload.slice(8, 8 + dataLength).toString());

            const user = await this.database.getUserByPrincipalId(principalId);
            if (!user) {
                return this.createErrorResponse(0x80010005);
            }

            // Update allowed fields
            const updates = {};
            if (userData.email) updates.email = userData.email;
            if (userData.username) updates.username = userData.username;

            await this.database.updateUser(user.id, updates);

            this.logger.info(`User data updated for Principal ID: ${principalId}`);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success code
            return response;

        } catch (error) {
            this.logger.error('Error updating user data:', error);
            return this.createErrorResponse(0x80010001);
        }
    }

    generatePrincipalId() {
        // Generate a Nintendo-style Principal ID (32-bit integer)
        // In real Nintendo Network, these are assigned sequentially
        // For emulation, we'll use random IDs starting from 1000000
        return Math.floor(Math.random() * 1000000) + 1000000;
    }

    generateAuthToken(principalId) {
        // Create a simple auth token (in production, this would be more sophisticated)
        const timestamp = Date.now();
        const data = `${principalId}-${timestamp}`;
        return crypto.createHash('sha256').update(data).digest('hex');
    }

    readString(buffer, offset) {
        const length = buffer.readUInt32LE(offset);
        return buffer.slice(offset + 4, offset + 4 + length).toString('utf8');
    }

    createErrorResponse(errorCode) {
        const response = Buffer.alloc(4);
        response.writeUInt32LE(errorCode, 0);
        return response;
    }
}

module.exports = AccountManager;
