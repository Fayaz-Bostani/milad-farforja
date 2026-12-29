const knex = require('knex');
const { types } = require('pg');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;
const hasLegacyConnectionSettings = process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME;

if (!connectionString && !hasLegacyConnectionSettings) {
  throw new Error('Set DATABASE_URL to your Supabase PostgreSQL connection string.');
}

// Keep PostgreSQL BIGINT identifiers/counts usable as numbers in the existing
// API handlers (the application has no values near Number.MAX_SAFE_INTEGER).
types.setTypeParser(types.builtins.INT8, value => Number(value));

const ssl = process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false };

const connection = connectionString
  ? { connectionString, ssl }
  : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 5432),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl,
    };

const db = knex({
  client: 'pg',
  connection,
  pool: {
    min: 0,
    max: Number(process.env.DB_POOL_MAX || 5),
    idleTimeoutMillis: 30000,
    afterCreate(conn, done) {
      conn.on('error', (err) => {
        console.error('Unexpected PostgreSQL pool error:', err.message);
      });
      done(null, conn);
    },
  },
  acquireConnectionTimeout: 10000,
});

module.exports = db;
