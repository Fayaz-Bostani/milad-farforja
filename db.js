const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'postgres',

    ssl: {
        rejectUnauthorized: false
    },

    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL error:', err.message);
});

// Test database connection
pool.query('SELECT NOW() AS current_time')
    .then((result) => {
        console.log('✅ Supabase PostgreSQL connected!');
        console.log('Database time:', result.rows[0].current_time);
    })
    .catch((err) => {
        console.error('❌ PostgreSQL connection failed:', err.message);
    });

module.exports = pool;