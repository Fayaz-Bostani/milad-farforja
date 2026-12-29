const db = require('../db');

// اعلان‌های مدیر (مثلاً سفارش تازه‌ی مشتری)
const getAll = async (req, res) => {
  try {
    const [items, countRow] = await Promise.all([
      db('notifications')
        .select('id', 'type', 'message', 'order_id', 'is_read', 'created_at')
        .orderBy('id', 'desc')
        .limit(20),
      db('notifications')
        .where({ is_read: false })
        .count('* as unread')
        .first(),
    ]);
    res.json({ items, unread: countRow.unread });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const markRead = async (req, res) => {
  try {
    await db('notifications').where({ id: req.params.id }).update({ is_read: true });
    res.json({ message: 'ok' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const markAllRead = async (req, res) => {
  try {
    await db('notifications').where({ is_read: false }).update({ is_read: true });
    res.json({ message: 'ok' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getAll, markRead, markAllRead };
