const config = require('../config/config');

class FriendService {
    constructor(database, logger) {
        this.database = database;
        this.logger = logger;
    }

    async handleRMC(methodId, payload) {
        try {
            switch (methodId) {
                case 1: // AddFriend
                    return await this.addFriend(payload);
                case 2: // RemoveFriend
                    return await this.removeFriend(payload);
                case 3: // GetFriendList
                    return await this.getFriendList(payload);
                case 4: // UpdatePresence
                    return await this.updatePresence(payload);
                case 5: // GetFriendPresence
                    return await this.getFriendPresence(payload);
                case 6: // SendFriendRequest
                    return await this.sendFriendRequest(payload);
                case 7: // AcceptFriendRequest
                    return await this.acceptFriendRequest(payload);
                case 8: // RejectFriendRequest
                    return await this.rejectFriendRequest(payload);
                case 9: // GetFriendRequests
                    return await this.getFriendRequests(payload);
                default:
                    this.logger.warn(`Unknown friend service method: ${methodId}`);
                    return this.createErrorResponse(0x80020002);
            }
        } catch (error) {
            this.logger.error('Error handling friend RMC:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async addFriend(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const userPrincipalId = payload.readUInt32LE(0);
            const friendPrincipalId = payload.readUInt32LE(4);

            this.logger.info(`Adding friend: ${userPrincipalId} -> ${friendPrincipalId}`);

            // Verify both users exist
            const user = await this.database.getUserByPrincipalId(userPrincipalId);
            const friend = await this.database.getUserByPrincipalId(friendPrincipalId);

            if (!user || !friend) {
                return this.createErrorResponse(0x80020004); // User not found
            }

            // Check if already friends
            const existingFriendship = await this.database.getFriendship(userPrincipalId, friendPrincipalId);
            if (existingFriendship) {
                return this.createErrorResponse(0x80020005); // Already friends
            }

            // Check friend limit
            const friendCount = await this.database.getFriendCount(userPrincipalId);
            if (friendCount >= config.MAX_FRIENDS) {
                return this.createErrorResponse(0x80020006); // Friend limit reached
            }

            // Add friendship (bidirectional)
            await this.database.addFriendship(userPrincipalId, friendPrincipalId);
            await this.database.addFriendship(friendPrincipalId, userPrincipalId);

            this.logger.info(`Friendship established: ${userPrincipalId} <-> ${friendPrincipalId}`);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error adding friend:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async removeFriend(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const userPrincipalId = payload.readUInt32LE(0);
            const friendPrincipalId = payload.readUInt32LE(4);

            this.logger.info(`Removing friend: ${userPrincipalId} -> ${friendPrincipalId}`);

            // Remove friendship (bidirectional)
            await this.database.removeFriendship(userPrincipalId, friendPrincipalId);
            await this.database.removeFriendship(friendPrincipalId, userPrincipalId);

            this.logger.info(`Friendship removed: ${userPrincipalId} <-> ${friendPrincipalId}`);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error removing friend:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async getFriendList(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80020003);
            }

            const principalId = payload.readUInt32LE(0);
            const friends = await this.database.getFriends(principalId);

            this.logger.debug(`Getting friend list for ${principalId}: ${friends.length} friends`);

            // Create friend list response
            const friendData = [];
            for (const friend of friends) {
                const friendInfo = {
                    principalId: friend.principalId,
                    username: friend.username,
                    isOnline: friend.isOnline,
                    lastSeen: friend.lastLogin,
                    currentGame: friend.currentGame || null,
                    presence: friend.presence || 'offline'
                };
                friendData.push(friendInfo);
            }

            const friendListJson = JSON.stringify(friendData);
            const response = Buffer.alloc(8 + friendListJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            response.writeUInt32LE(friendData.length, 4); // Friend count
            Buffer.from(friendListJson).copy(response, 8);

            return response;

        } catch (error) {
            this.logger.error('Error getting friend list:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async updatePresence(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const principalId = payload.readUInt32LE(0);
            const presenceLength = payload.readUInt32LE(4);
            const presenceData = JSON.parse(payload.slice(8, 8 + presenceLength).toString());

            this.logger.debug(`Updating presence for ${principalId}:`, presenceData);

            // Update user presence in database
            await this.database.updateUserPresence(principalId, presenceData);

            // Notify friends of presence change
            const friends = await this.database.getFriendPrincipalIds(principalId);
            for (const friendId of friends) {
                // In a real implementation, this would send notifications
                this.logger.debug(`Notifying friend ${friendId} of presence change`);
            }

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error updating presence:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async getFriendPresence(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80020003);
            }

            const principalId = payload.readUInt32LE(0);
            const user = await this.database.getUserByPrincipalId(principalId);

            if (!user) {
                return this.createErrorResponse(0x80020004);
            }

            const presenceData = {
                principalId: user.principalId,
                isOnline: user.isOnline,
                presence: user.presence || 'offline',
                currentGame: user.currentGame || null,
                lastSeen: user.lastLogin
            };

            const presenceJson = JSON.stringify(presenceData);
            const response = Buffer.alloc(4 + presenceJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            Buffer.from(presenceJson).copy(response, 4);

            return response;

        } catch (error) {
            this.logger.error('Error getting friend presence:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async sendFriendRequest(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const fromPrincipalId = payload.readUInt32LE(0);
            const toPrincipalId = payload.readUInt32LE(4);

            this.logger.info(`Friend request: ${fromPrincipalId} -> ${toPrincipalId}`);

            // Verify users exist
            const fromUser = await this.database.getUserByPrincipalId(fromPrincipalId);
            const toUser = await this.database.getUserByPrincipalId(toPrincipalId);

            if (!fromUser || !toUser) {
                return this.createErrorResponse(0x80020004);
            }

            // Check if request already exists
            const existingRequest = await this.database.getFriendRequest(fromPrincipalId, toPrincipalId);
            if (existingRequest) {
                return this.createErrorResponse(0x80020007); // Request already sent
            }

            // Check if already friends
            const existingFriendship = await this.database.getFriendship(fromPrincipalId, toPrincipalId);
            if (existingFriendship) {
                return this.createErrorResponse(0x80020005); // Already friends
            }

            // Create friend request
            await this.database.createFriendRequest(fromPrincipalId, toPrincipalId);

            this.logger.info(`Friend request sent: ${fromPrincipalId} -> ${toPrincipalId}`);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error sending friend request:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async acceptFriendRequest(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const toPrincipalId = payload.readUInt32LE(0);
            const fromPrincipalId = payload.readUInt32LE(4);

            this.logger.info(`Accepting friend request: ${fromPrincipalId} -> ${toPrincipalId}`);

            // Verify request exists
            const request = await this.database.getFriendRequest(fromPrincipalId, toPrincipalId);
            if (!request) {
                return this.createErrorResponse(0x80020008); // Request not found
            }

            // Create friendship
            await this.database.addFriendship(fromPrincipalId, toPrincipalId);
            await this.database.addFriendship(toPrincipalId, fromPrincipalId);

            // Remove friend request
            await this.database.removeFriendRequest(fromPrincipalId, toPrincipalId);

            this.logger.info(`Friend request accepted: ${fromPrincipalId} <-> ${toPrincipalId}`);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error accepting friend request:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async rejectFriendRequest(payload) {
        try {
            if (payload.length < 8) {
                return this.createErrorResponse(0x80020003);
            }

            const toPrincipalId = payload.readUInt32LE(0);
            const fromPrincipalId = payload.readUInt32LE(4);

            this.logger.info(`Rejecting friend request: ${fromPrincipalId} -> ${toPrincipalId}`);

            // Remove friend request
            await this.database.removeFriendRequest(fromPrincipalId, toPrincipalId);

            const response = Buffer.alloc(4);
            response.writeUInt32LE(0, 0); // Success
            return response;

        } catch (error) {
            this.logger.error('Error rejecting friend request:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    async getFriendRequests(payload) {
        try {
            if (payload.length < 4) {
                return this.createErrorResponse(0x80020003);
            }

            const principalId = payload.readUInt32LE(0);
            const requests = await this.database.getFriendRequestsForUser(principalId);

            this.logger.debug(`Getting friend requests for ${principalId}: ${requests.length} requests`);

            const requestData = requests.map(request => ({
                fromPrincipalId: request.fromPrincipalId,
                fromUsername: request.fromUsername,
                sentAt: request.createdAt
            }));

            const requestsJson = JSON.stringify(requestData);
            const response = Buffer.alloc(8 + requestsJson.length);
            
            response.writeUInt32LE(0, 0); // Success
            response.writeUInt32LE(requestData.length, 4); // Request count
            Buffer.from(requestsJson).copy(response, 8);

            return response;

        } catch (error) {
            this.logger.error('Error getting friend requests:', error);
            return this.createErrorResponse(0x80020001);
        }
    }

    createErrorResponse(errorCode) {
        const response = Buffer.alloc(4);
        response.writeUInt32LE(errorCode, 0);
        return response;
    }
}

module.exports = FriendService;
