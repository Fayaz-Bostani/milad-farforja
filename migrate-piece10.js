// PostgreSQL invoice/product additions retained for existing deployments.
// New databases should use `node run-migrations.js` instead.
require('dotenv').config();
const db = require('./db');

const STATEMENTS = [
  'ALTER TABLE products ADD COLUMN IF NOT EXISTS note TEXT NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_name_text VARCHAR(150) NULL',
  'ALTER TABLE invoices ALTER COLUMN customer_id DROP NOT NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS order_id BIGINT NULL REFERENCES orders(id) ON DELETE SET NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS factory_name VARCHAR(150) NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS factory_address VARCHAR(255) NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS factory_phone VARCHAR(100) NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_weight NUMERIC(12,2) NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_total_weight BOOLEAN NOT NULL DEFAULT TRUE',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS show_total_quantity BOOLEAN NOT NULL DEFAULT TRUE',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS total_quantity VARCHAR(50) NULL',
  'ALTER TABLE invoices ADD COLUMN IF NOT EXISTS qr_data TEXT NULL',
  'ALTER TABLE invoices ALTER COLUMN qr_data TYPE TEXT USING qr_data::TEXT',
  'ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS specifications VARCHAR(255) NULL',
];

(async () => {
  try {
    for (const sql of STATEMENTS) {
      await db.raw(sql);
      console.log('✅', sql);
    }
    console.log('\nMigration complete.');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
})();
