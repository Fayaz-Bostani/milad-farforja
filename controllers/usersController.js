const bcrypt = require('bcryptjs');
const db = require('../db');
const toBoolean = require('../utils/boolean');

// نقش‌های قابل تعیین: فقط مالک می‌تواند ادمین بسازد؛ نقش «مالک» از طریق API قابل تعیین نیست
const ASSIGNABLE = ['admin', 'staff', 'customer'];

// آیا درخواست‌دهنده اجازه دست‌زدن به این کاربر هدف را دارد؟
// ادمین فقط روی کارگر و مشتری اختیار دارد؛ مالک روی همه (به‌جز خودش در برخی کارها)
const canManage = (reqUser, targetRole) => {
  if (reqUser.role === 'owner') return true;
  return targetRole === 'staff' || targetRole === 'customer';
};

const getTarget = async (id) => {
  const [rows] = await db.query('SELECT id, role FROM users WHERE id = ?', [id]);
  return rows[0] || null;
};

// لیست همه کاربران (ادمین)
const getAllUsers = async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id, name, email, role, is_approved, is_active, created_at FROM users ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// اگر حساب مشتری هنوز پرونده‌ی مشتری ندارد، یک پرونده‌ی تازه می‌سازد و وصلش می‌کند
// (برگرداندن true یعنی پرونده تازه ساخته شد). کد پرونده را بعداً می‌شود از صفحه‌ی مشتریان عوض کرد.
const ensureCustomerFile = async (userId) => {
  const [linked] = await db.query('SELECT id FROM customers WHERE user_id = ?', [userId]);
  if (linked.length) return false;
  const [u] = await db.query('SELECT name FROM users WHERE id = ?', [userId]);
  if (!u.length) return false;
  let code = `WEB-${userId}`;
  const [dup] = await db.query('SELECT id FROM customers WHERE customer_code = ?', [code]);
  if (dup.length) code = `WEB-${userId}-${Date.now().toString().slice(-4)}`;
  await db.query(
    'INSERT INTO customers (customer_code, name, phone, address, user_id) VALUES (?,?,?,?,?)',
    [code, u[0].name, '', '', userId]
  );
  return true;
};

// تأیید یا رد کاربر
const approveUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { is_approved } = req.body;
    const approved = toBoolean(is_approved);

    const target = await getTarget(id);
    if (!target) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (!canManage(req.user, target.role))
      return res.status(403).json({ message: 'شما اجازه‌ی تغییر این کاربر را ندارید.' });

    await db.query('UPDATE users SET is_approved = ? WHERE id = ?', [approved, id]);

    // مشتریِ تازه‌تأییدشده: اگر پرونده نداشت، خودکار ساخته و وصل می‌شود
    // (اگر این بخش خطا بدهد، خودِ تأیید خراب نمی‌شود)
    let createdFile = false;
    if (approved && target.role === 'customer') {
      try { createdFile = await ensureCustomerFile(id); }
      catch (e) { console.error('auto customer file failed:', e.message); }
    }

    res.json({
      message: approved
        ? (createdFile ? 'کاربر تأیید شد و پرونده‌ی مشتری برایش ساخته شد.' : 'کاربر تأیید شد.')
        : 'تأیید کاربر لغو شد.'
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// تغییر نقش یا دسترسی
const updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    const { role, is_active, custom_permissions } = req.body;
    const active = is_active === undefined ? undefined : toBoolean(is_active);

    const target = await getTarget(id);
    if (!target) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (!canManage(req.user, target.role))
      return res.status(403).json({ message: 'شما اجازه‌ی تغییر این کاربر را ندارید.' });
    if (target.role === 'owner' && (role || active === false))
      return res.status(400).json({ message: 'نقش و فعال‌بودن حساب مالک قابل تغییر نیست.' });

    if (role) {
      if (!ASSIGNABLE.includes(role))
        return res.status(400).json({ message: 'نقش نامعتبر است.' });
      if (role === 'admin' && req.user.role !== 'owner')
        return res.status(403).json({ message: 'فقط مالک می‌تواند ادمین تعیین کند.' });
    }

    const fields = [];
    const values = [];

    if (role) { fields.push('role = ?'); values.push(role); }
    if (active !== undefined) { fields.push('is_active = ?'); values.push(active); }
    if (custom_permissions !== undefined) {
      fields.push('custom_permissions = ?');
      values.push(JSON.stringify(custom_permissions));
    }

    if (fields.length === 0)
      return res.status(400).json({ message: 'هیچ فیلدی برای بروزرسانی ارسال نشد.' });

    values.push(id);
    await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'کاربر بروزرسانی شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// حذف کاربر
const deleteUser = async (req, res) => {
  let conn;
  try {
    const { id } = req.params;
    if (parseInt(id) === req.user.id)
      return res.status(400).json({ message: 'نمی‌توانید حساب خودتان را حذف کنید.' });

    const target = await getTarget(id);
    if (!target) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (target.role === 'owner')
      return res.status(400).json({ message: 'حساب مالک قابل حذف نیست.' });
    if (!canManage(req.user, target.role))
      return res.status(403).json({ message: 'شما اجازه‌ی حذف این کاربر را ندارید.' });

    conn = await db.getConnection();
    await conn.beginTransaction();

    // Disconnect linked profiles, then remove the user as one database change.
    await conn.query('UPDATE customers SET user_id = NULL WHERE user_id = ?', [id]);
    await conn.query('UPDATE workers SET user_id = NULL WHERE user_id = ?', [id]);
    await conn.query('DELETE FROM users WHERE id = ?', [id]);
    await conn.commit();
    res.json({ message: 'کاربر حذف شد.' });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  } finally {
    if (conn) conn.release();
  }
};

// وصل کردن حساب کاربری مشتری به یک پرونده مشتری موجود
const linkCustomer = async (req, res) => {
  let conn;
  try {
    const { id } = req.params;
    const { customer_id } = req.body;

    const [userRows] = await db.query('SELECT role FROM users WHERE id = ?', [id]);
    if (!userRows.length) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (userRows[0].role !== 'customer')
      return res.status(400).json({ message: 'فقط حساب‌های مشتری قابل اتصال به پرونده مشتری هستند.' });

    conn = await db.getConnection();
    await conn.beginTransaction();
    if (customer_id) {
      const [customerRows] = await conn.query(
        'SELECT user_id FROM customers WHERE id = ? FOR UPDATE',
        [customer_id]
      );
      if (!customerRows.length) {
        await conn.rollback();
        return res.status(404).json({ message: 'پرونده مشتری یافت نشد.' });
      }
      if (customerRows[0].user_id && String(customerRows[0].user_id) !== String(id)) {
        await conn.rollback();
        return res.status(400).json({ message: 'این پرونده قبلاً به حساب دیگری وصل شده است.' });
      }
      await conn.query(
        'UPDATE customers SET user_id = NULL WHERE user_id = ? AND id <> ?',
        [id, customer_id]
      );
      await conn.query('UPDATE customers SET user_id = ? WHERE id = ?', [id, customer_id]);
    } else {
      await conn.query('UPDATE customers SET user_id = NULL WHERE user_id = ?', [id]);
    }
    await conn.commit();
    res.json({ message: 'اتصال حساب کاربر بروزرسانی شد.' });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  } finally {
    if (conn) conn.release();
  }
};

// وصل کردن حساب کاربری کارگر به یک پرونده‌ی کارگر موجود
const linkWorker = async (req, res) => {
  let conn;
  try {
    const { id } = req.params;
    const { worker_id } = req.body;

    const [userRows] = await db.query('SELECT role FROM users WHERE id = ?', [id]);
    if (!userRows.length) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (userRows[0].role !== 'staff')
      return res.status(400).json({ message: 'فقط حساب‌های کارگر قابل اتصال به پرونده‌ی کارگر هستند.' });

    conn = await db.getConnection();
    await conn.beginTransaction();
    if (worker_id) {
      const [workerRows] = await conn.query(
        'SELECT user_id FROM workers WHERE id = ? FOR UPDATE',
        [worker_id]
      );
      if (!workerRows.length) {
        await conn.rollback();
        return res.status(404).json({ message: 'پرونده‌ی کارگر یافت نشد.' });
      }
      if (workerRows[0].user_id && String(workerRows[0].user_id) !== String(id)) {
        await conn.rollback();
        return res.status(400).json({ message: 'این پرونده قبلاً به حساب دیگری وصل شده است.' });
      }
      await conn.query(
        'UPDATE workers SET user_id = NULL WHERE user_id = ? AND id <> ?',
        [id, worker_id]
      );
      await conn.query('UPDATE workers SET user_id = ? WHERE id = ?', [id, worker_id]);
    } else {
      await conn.query('UPDATE workers SET user_id = NULL WHERE user_id = ?', [id]);
    }
    await conn.commit();
    res.json({ message: 'اتصال حساب کارگر بروزرسانی شد.' });
  } catch (err) {
    if (conn) await conn.rollback();
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  } finally {
    if (conn) conn.release();
  }
};

module.exports = { getAllUsers, approveUser, updateUser, deleteUser, linkCustomer, linkWorker };
