# Nintendo 3DS Emulation Server

## Overview

This project is a comprehensive Nintendo 3DS emulation server that provides online functionality for Nintendo 3DS games, particularly Mario Kart 7. The server implements custom protocols to handle authentication, friend list management, and multiplayer gaming features that would normally rely on Nintendo's discontinued online services.

The system consists of a Node.js backend with Express.js for web interfaces and custom UDP protocol handling for Nintendo 3DS console communication. It includes a SQLite database for user data persistence and a web-based administration panel for server management.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Backend Architecture
- **Express.js Server**: Handles HTTP requests for the web interface and API endpoints
- **UDP Server**: Custom implementation for handling Nintendo 3DS protocol communication
- **Service-Oriented Architecture**: Modular services for authentication, friends management, and Mario Kart 7 functionality
- **Protocol Handler**: Custom Nintendo 3DS packet parsing and response system

### Database Design
- **SQLite Database**: Lightweight database for user data, friendships, game sessions, and administrative data
- **Models Layer**: Object-relational mapping for users, friendships, and game sessions
- **Migration System**: SQL-based table creation and schema management

### Authentication System
- **Dual Authentication**: Separate authentication flows for Nintendo 3DS consoles and web interface
- **Session Management**: Token-based sessions for both console and web authentication
- **Security Middleware**: Request validation, rate limiting, and CORS protection

### Game Services
- **Mario Kart 7 Service**: Multiplayer lobby management, race coordination, and leaderboard tracking
- **Friends Service**: Friend list management, friend requests, and presence tracking
- **Nintendo Protocol Service**: Packet parsing and protocol-specific message handling

### Web Interface
- **Admin Dashboard**: HTML/CSS/JavaScript interface for server administration
- **Real-time Monitoring**: Server status monitoring and user management
- **Bootstrap UI**: Responsive design with modern web standards

## External Dependencies

### Core Runtime Dependencies
- **Node.js**: JavaScript runtime environment
- **Express.js**: Web application framework for HTTP server and routing
- **SQLite3**: Embedded database for data persistence
- **CORS**: Cross-origin resource sharing middleware for web security

### Frontend Dependencies
- **Bootstrap 5**: CSS framework for responsive UI design
- **Font Awesome**: Icon library for web interface elements
- **Vanilla JavaScript**: Client-side scripting without additional frameworks

### Development Tools
- **Crypto Module**: Built-in Node.js cryptography for encryption and hashing
- **DGRAM Module**: UDP socket implementation for console communication
- **File System Operations**: Log file management and static file serving

### External Integrations
- **Nintendo 3DS Protocol**: Custom implementation of Nintendo's proprietary communication protocol
- **Friend Code System**: Nintendo's friend identification system integration
- **Game-specific Protocols**: Mario Kart 7 multiplayer communication standards