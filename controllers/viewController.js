const db = require('../db');

// فهرست محصولات برای کارگر (فقط‌خواندنی؛ بدون یادداشت داخلی مدیر)
const getWorkerProducts = async (req, res) => {
  try {
    const rows = await db('products as p')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select(
        'p.id',
        'p.product_code',
        'p.name',
        'c.name as category_name',
        'p.weight',
        'p.height',
        'p.width',
        'p.description',
        'p.image_path'
      )
      .where('p.is_active', true)
      .orderBy('p.name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getWorkerProducts };
