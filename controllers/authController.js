const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

// ورود
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password)
      return res.status(400).json({ message: 'ایمیل و رمز عبور الزامی است.' });

    const user = await db('users')
      .where({ email, is_active: true })
      .first();

    if (!user)
      return res.status(401).json({ message: 'ایمیل یا رمز عبور اشتباه است.' });

    if (!user.is_approved)
      return res.status(403).json({ message: 'حساب شما هنوز تأیید نشده. لطفاً منتظر تأیید ادمین باشید.' });

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match)
      return res.status(401).json({ message: 'ایمیل یا رمز عبور اشتباه است.' });

    const token = jwt.sign(
      { id: user.id, name: user.name, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// ثبت‌نام (نیاز به تأیید ادمین)
const register = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !email || !password)
      return res.status(400).json({ message: 'نام، ایمیل و رمز عبور الزامی است.' });

    const existing = await db('users').select('id').where({ email }).first();
    if (existing)
      return res.status(409).json({ message: 'این ایمیل قبلاً ثبت شده است.' });

    const hash = await bcrypt.hash(password, 10);
    const allowedRole = ['staff', 'customer'].includes(role) ? role : 'customer';

    await db('users').insert({
      name,
      email,
      password_hash: hash,
      role: allowedRole,
      is_approved: false,
    });

    res.status(201).json({ message: 'ثبت‌نام موفق. منتظر تأیید ادمین باشید.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// گرفتن اطلاعات کاربر فعلی
const getMe = async (req, res) => {
  try {
    const user = await db('users')
      .select('id', 'name', 'email', 'role', 'is_approved', 'custom_permissions', 'created_at')
      .where({ id: req.user.id })
      .first();
    if (!user)
      return res.status(404).json({ message: 'کاربر یافت نشد.' });

    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

module.exports = { login, register, getMe };
