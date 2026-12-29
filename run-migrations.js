// Run with: npm run migrate
// Reads DATABASE_URL from .env and applies the PostgreSQL schema/migrations.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const db = require('./db');

const FILES = [
  'database/schema.sql',
  'migration_invoice_columns.sql',
  'migration_boolean_columns.sql',
  'migration_worker_link.sql',
  'migration_worker_ledger.sql',
  'migration_notifications_qr.sql',
];

(async () => {
  try {
    console.log('Database: Supabase PostgreSQL');
    for (const file of FILES) {
      const fullPath = path.join(__dirname, file);
      if (!fs.existsSync(fullPath)) throw new Error(`Migration file not found: ${file}`);
      console.log(`\n── ${file}`);

      const statements = fs.readFileSync(fullPath, 'utf8')
        .split('\n')
        .filter(line => !line.trim().startsWith('--'))
        .join('\n')
        .split(';')
        .map(statement => statement.trim())
        .filter(Boolean);

      for (const sql of statements) {
        await db.raw(sql);
        console.log('✅', sql.replace(/\s+/g, ' ').slice(0, 80));
      }
    }
    console.log('\nMigrations complete.');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
})();
