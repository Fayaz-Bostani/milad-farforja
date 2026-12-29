require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');

const app = express();

// ---- پوشه‌های آپلود ----
['uploads/products', 'uploads/orders', 'uploads/hero', 'uploads/site'].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// ---- Middleware ----
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ---- فایل‌های استاتیک (عکس‌ها) ----
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ---- روت‌ها ----
app.use('/api', require('./routes/index'));

// ---- روت سلامت ----
app.get('/health', (req, res) => res.json({ status: 'ok', message: 'سرور کارخانه میلاد فرفورژه فعال است.' }));

// ---- مدیریت خطا ----
app.use((req, res) => res.status(404).json({ message: 'مسیر یافت نشد.' }));
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'خطای داخلی سرور.' });
});

const PORT = process.env.PORT || 5000;
const db = require('./db');
const bcrypt = require('bcryptjs');

async function start() {
  try {
    await db.raw('SELECT 1');
    const schemaResult = await db.raw(`
      SELECT to_regclass('public.users') AS users_table,
             EXISTS (
               SELECT 1 FROM information_schema.columns
               WHERE table_schema = 'public'
                 AND table_name = 'invoices'
                 AND column_name = 'customer_name_text'
             ) AS invoice_schema_ready
    `);
    const schemaRow = schemaResult.rows[0];
    if (!schemaRow?.users_table || !schemaRow?.invoice_schema_ready) {
      throw new Error('Database schema is incomplete. Run `npm run migrate` first.');
    }
    console.log('✅ Supabase PostgreSQL connected.');

    // Create the initial admin only if it does not exist.
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (email && password) {
      const hashedPassword = await bcrypt.hash(password, 10);
      await db('users')
        .insert({
          name: process.env.ADMIN_NAME || 'Administrator',
          email,
          password_hash: hashedPassword,
          role: 'owner',
          is_approved: true,
          is_active: true,
        })
        .onConflict('email')
        .ignore();
      console.log('✅ Admin initialization checked.');
    }

    app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
  } catch (err) {
    console.error('❌ PostgreSQL startup failed:', err.message);
    process.exitCode = 1;
    await db.destroy();
  }
}

start();
