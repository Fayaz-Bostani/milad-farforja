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

const getTarget = (id) =>
  db('users').select('id', 'role').where({ id }).first();

// لیست همه کاربران (ادمین)
const getAllUsers = async (req, res) => {
  try {
    const rows = await db('users')
      .select('id', 'name', 'email', 'role', 'is_approved', 'is_active', 'created_at')
      .orderBy('created_at', 'desc');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// اگر حساب مشتری هنوز پرونده‌ی مشتری ندارد، یک پرونده‌ی تازه می‌سازد و وصلش می‌کند
// (برگرداندن true یعنی پرونده تازه ساخته شد). کد پرونده را بعداً می‌شود از صفحه‌ی مشتریان عوض کرد.
const ensureCustomerFile = async (userId) => {
  const linked = await db('customers').select('id').where({ user_id: userId }).first();
  if (linked) return false;
  const user = await db('users').select('name').where({ id: userId }).first();
  if (!user) return false;
  let code = `WEB-${userId}`;
  const dup = await db('customers').select('id').where({ customer_code: code }).first();
  if (dup) code = `WEB-${userId}-${Date.now().toString().slice(-4)}`;
  await db('customers').insert({
    customer_code: code,
    name: user.name,
    phone: '',
    address: '',
    user_id: userId,
  });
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

    await db('users').where({ id }).update({ is_approved: approved });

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

    const updates = {};
    if (role) updates.role = role;
    if (active !== undefined) updates.is_active = active;
    if (custom_permissions !== undefined) {
      updates.custom_permissions = JSON.stringify(custom_permissions);
    }

    if (Object.keys(updates).length === 0)
      return res.status(400).json({ message: 'هیچ فیلدی برای بروزرسانی ارسال نشد.' });

    await db('users').where({ id }).update(updates);
    res.json({ message: 'کاربر بروزرسانی شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// حذف کاربر
const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (parseInt(id, 10) === req.user.id)
      return res.status(400).json({ message: 'نمی‌توانید حساب خودتان را حذف کنید.' });

    const target = await getTarget(id);
    if (!target) return res.status(404).json({ message: 'کاربر یافت نشد.' });
    if (target.role === 'owner')
      return res.status(400).json({ message: 'حساب مالک قابل حذف نیست.' });
    if (!canManage(req.user, target.role))
      return res.status(403).json({ message: 'شما اجازه‌ی حذف این کاربر را ندارید.' });

    await db.transaction(async (trx) => {
      // Disconnect linked profiles, then remove the user as one database change.
      await trx('customers').where({ user_id: id }).update({ user_id: null });
      await trx('workers').where({ user_id: id }).update({ user_id: null });
      await trx('users').where({ id }).del();
    });

    res.json({ message: 'کاربر حذف شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

const linkProfile = async ({
  userId,
  profileId,
  table,
  expectedRole,
  invalidRoleMessage,
  notFoundMessage,
  successMessage,
}) => {
  const user = await db('users').select('role').where({ id: userId }).first();
  if (!user) return { status: 404, message: 'کاربر یافت نشد.' };
  if (user.role !== expectedRole) return { status: 400, message: invalidRoleMessage };

  const outcome = await db.transaction(async (trx) => {
    if (profileId) {
      const profile = await trx(table)
        .select('user_id')
        .where({ id: profileId })
        .forUpdate()
        .first();
      if (!profile) return { status: 404, message: notFoundMessage };
      if (profile.user_id && String(profile.user_id) !== String(userId)) {
        return { status: 400, message: 'این پرونده قبلاً به حساب دیگری وصل شده است.' };
      }
      await trx(table).where({ user_id: userId }).whereNot({ id: profileId }).update({ user_id: null });
      await trx(table).where({ id: profileId }).update({ user_id: userId });
    } else {
      await trx(table).where({ user_id: userId }).update({ user_id: null });
    }
    return { status: 200, message: successMessage };
  });

  return outcome;
};

// وصل کردن حساب کاربری مشتری به یک پرونده مشتری موجود
const linkCustomer = async (req, res) => {
  try {
    const result = await linkProfile({
      userId: req.params.id,
      profileId: req.body.customer_id,
      table: 'customers',
      expectedRole: 'customer',
      invalidRoleMessage: 'فقط حساب‌های مشتری قابل اتصال به پرونده مشتری هستند.',
      notFoundMessage: 'پرونده مشتری یافت نشد.',
      successMessage: 'اتصال حساب کاربر بروزرسانی شد.',
    });
    res.status(result.status).json({ message: result.message });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// وصل کردن حساب کاربری کارگر به یک پرونده‌ی کارگر موجود
const linkWorker = async (req, res) => {
  try {
    const result = await linkProfile({
      userId: req.params.id,
      profileId: req.body.worker_id,
      table: 'workers',
      expectedRole: 'staff',
      invalidRoleMessage: 'فقط حساب‌های کارگر قابل اتصال به پرونده‌ی کارگر هستند.',
      notFoundMessage: 'پرونده‌ی کارگر یافت نشد.',
      successMessage: 'اتصال حساب کارگر بروزرسانی شد.',
    });
    res.status(result.status).json({ message: result.message });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

module.exports = { getAllUsers, approveUser, updateUser, deleteUser, linkCustomer, linkWorker };
