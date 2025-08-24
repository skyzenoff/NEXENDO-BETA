const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs').promises;
const logger = require('../utils/logger');

class Database {
    constructor() {
        this.db = null;
        this.dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'nintendo3ds.db');
    }

    async initialize() {
        try {
            this.db = new sqlite3.Database(this.dbPath);
            
            // Enable foreign keys
            await this.run('PRAGMA foreign_keys = ON');
            
            // Create tables
            await this.createTables();
            
            logger.info('Database connection established');
        } catch (error) {
            logger.error('Database initialization error:', error);
            throw error;
        }
    }

    async createTables() {
        const initSqlPath = path.join(__dirname, '..', 'database', 'init.sql');
        
        try {
            const sql = await fs.readFile(initSqlPath, 'utf8');
            
            // Split SQL properly handling triggers and multi-statement blocks
            const statements = this.parseSQL(sql);
            
            for (const statement of statements) {
                if (statement.trim()) {
                    await this.run(statement.trim());
                }
            }
            
            logger.info('Database tables created successfully');
        } catch (error) {
            logger.error('Error creating tables:', error);
            throw error;
        }
    }

    parseSQL(sql) {
        const statements = [];
        let currentStatement = '';
        let insideTrigger = false;
        let triggerDepth = 0;
        
        // Remove comments and normalize line endings
        const cleanSql = sql
            .replace(/--.*$/gm, '') // Remove line comments
            .replace(/\/\*[\s\S]*?\*\//g, '') // Remove block comments
            .replace(/\r\n/g, '\n')
            .replace(/\r/g, '\n');
        
        const lines = cleanSql.split('\n');
        
        for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;
            
            currentStatement += line + '\n';
            
            // Check for trigger start
            if (trimmedLine.toUpperCase().includes('CREATE TRIGGER')) {
                insideTrigger = true;
                triggerDepth = 0;
            }
            
            // Count BEGIN/END pairs in triggers
            if (insideTrigger) {
                if (trimmedLine.toUpperCase().includes('BEGIN')) {
                    triggerDepth++;
                } else if (trimmedLine.toUpperCase().includes('END;')) {
                    triggerDepth--;
                    if (triggerDepth <= 0) {
                        insideTrigger = false;
                        statements.push(currentStatement.trim());
                        currentStatement = '';
                        continue;
                    }
                }
            }
            
            // Handle regular statements
            if (!insideTrigger && trimmedLine.endsWith(';')) {
                statements.push(currentStatement.trim());
                currentStatement = '';
            }
        }
        
        // Add any remaining statement
        if (currentStatement.trim()) {
            statements.push(currentStatement.trim());
        }
        
        return statements.filter(stmt => stmt.length > 0);
    }

    run(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.run(sql, params, function(err) {
                if (err) {
                    logger.error('SQL run error:', err, 'Query:', sql);
                    reject(err);
                } else {
                    resolve({ id: this.lastID, changes: this.changes });
                }
            });
        });
    }

    get(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.get(sql, params, (err, row) => {
                if (err) {
                    logger.error('SQL get error:', err, 'Query:', sql);
                    reject(err);
                } else {
                    resolve(row);
                }
            });
        });
    }

    all(sql, params = []) {
        return new Promise((resolve, reject) => {
            this.db.all(sql, params, (err, rows) => {
                if (err) {
                    logger.error('SQL all error:', err, 'Query:', sql);
                    reject(err);
                } else {
                    resolve(rows);
                }
            });
        });
    }

    async transaction(callback) {
        await this.run('BEGIN TRANSACTION');
        try {
            const result = await callback(this);
            await this.run('COMMIT');
            return result;
        } catch (error) {
            await this.run('ROLLBACK');
            throw error;
        }
    }

    async close() {
        if (this.db) {
            return new Promise((resolve) => {
                this.db.close((err) => {
                    if (err) {
                        logger.error('Error closing database:', err);
                    }
                    resolve();
                });
            });
        }
    }
}

module.exports = new Database();
