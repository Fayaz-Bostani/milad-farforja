const { Pool, types } = require('pg');
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;
const hasLegacyConnectionSettings = process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME;

if (!connectionString && !hasLegacyConnectionSettings) {
  throw new Error('Set DATABASE_URL to your Supabase PostgreSQL connection string.');
}

// Keep PostgreSQL BIGINT identifiers/counts usable as numbers in the existing
// API handlers (the application has no values near Number.MAX_SAFE_INTEGER).
types.setTypeParser(types.builtins.INT8, value => Number(value));

const pool = new Pool({
  ...(connectionString
    ? { connectionString }
    : {
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
      }),
  // Supabase requires TLS. The certificate may be provided separately by some
  // providers, so do not require a locally installed CA certificate here.
  ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: Number(process.env.DB_POOL_MAX || 5),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err.message);
});

// Keep the controllers' existing result shape while sending PostgreSQL SQL to
// pg and translating their placeholders into PostgreSQL's $1, $2 form.
function toPostgres(sql, params = []) {
  let output = '';
  let quote = null;
  let parameterIndex = 0;

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];

    if (quote) {
      if (char === quote) {
        // SQL escapes quote characters by doubling them.
        if (sql[i + 1] === quote) {
          output += char + char;
          i += 1;
          continue;
        }
        quote = null;
      }
      output += char === '`' ? '"' : char;
      continue;
    }

    if (char === "'" || char === '"' || char === '`') {
      quote = char;
      output += char === '`' ? '"' : char;
      continue;
    }

    if (char === '?') {
      parameterIndex += 1;
      output += `$${parameterIndex}`;
      continue;
    }

    output += char;
  }

  if (parameterIndex !== params.length && !/\$\d+/.test(sql)) {
    throw new Error(`SQL parameter count mismatch: expected ${parameterIndex}, received ${params.length}.`);
  }

  return output;
}

function addReturningId(sql) {
  const statement = sql.trim().replace(/;\s*$/, '');
  if (!/^INSERT\s+INTO\s+/i.test(statement) || /\bRETURNING\b/i.test(statement)) return statement;

  // `settings` is keyed by setting_key and intentionally has no numeric id.
  if (/^INSERT\s+INTO\s+(?:public\.)?settings\b/i.test(statement)) return statement;
  return `${statement} RETURNING id`;
}

async function execute(client, sql, params = []) {
  const normalizedSql = toPostgres(sql, params);
  const queryText = addReturningId(normalizedSql);

  try {
    const result = await client.query(queryText, params.map(value => value === undefined ? null : value));
    if (result.command === 'SELECT' || result.command === 'SHOW') return [result.rows];

    return [{
      insertId: result.rows[0]?.id,
      affectedRows: result.rowCount || 0,
      rows: result.rows,
    }];
  } catch (err) {
    // Preserve PostgreSQL error codes (for example 23505 for unique conflicts).
    throw err;
  }
}

const db = {
  query(sql, params = []) {
    return execute(pool, sql, params);
  },

  async getConnection() {
    const client = await pool.connect();
    return {
      query(sql, params = []) {
        return execute(client, sql, params);
      },
      beginTransaction() {
        return client.query('BEGIN');
      },
      commit() {
        return client.query('COMMIT');
      },
      rollback() {
        return client.query('ROLLBACK');
      },
      release() {
        client.release();
      },
    };
  },

  end() {
    return pool.end();
  },
};

module.exports = db;
