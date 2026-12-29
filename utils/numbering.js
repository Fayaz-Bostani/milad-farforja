const db = require('../db');

// شماره بعدی = بزرگ‌ترین شمارهٔ «فقط عددی» + ۱ (شماره‌های غیرعددی مثل ONL... نادیده گرفته می‌شوند)
const COLS = { orders: 'order_number', invoices: 'bill_number' };

async function nextNumber(table, conn = db) {
  const col = COLS[table];
  if (!col) throw new Error('جدول نامعتبر');
  const row = await conn(table)
    .select(
      conn.raw("COALESCE(MAX(??::numeric) FILTER (WHERE ?? ~ '^[0-9]+$'), 0) + 1 AS n", [col, col])
    )
    .first();
  return String(row.n);
}

module.exports = { nextNumber };
