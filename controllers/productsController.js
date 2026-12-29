const db = require('../db');
const toBoolean = require('../utils/boolean');
const multer = require('multer');
const path = require('path');

// تنظیم آپلود عکس
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/products/'),
  filename:    (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

const getAll = async (req, res) => {
  try {
    const rows = await db('products as p')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select('p.*', 'c.name as category_name')
      .where('p.is_active', true)
      .orderBy('p.name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// محصولات برای QR Code (عمومی - بدون احراز هویت)
const getPublic = async (req, res) => {
  try {
    const rows = await db('products as p')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select('p.id', 'p.name', 'p.weight', 'p.height', 'p.width', 'p.image_path', 'p.description', 'c.name as category_name')
      .where('p.is_active', true)
      .orderBy(['c.name', 'p.name']);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getOne = async (req, res) => {
  try {
    const product = await db('products as p')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select('p.*', 'c.name as category_name')
      .where('p.id', req.params.id)
      .first();
    if (!product) return res.status(404).json({ message: 'محصول یافت نشد.' });
    res.json(product);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const create = async (req, res) => {
  try {
    const { product_code, name, category_id, weight, height, width, description, is_custom, note } = req.body;
    const image_path = req.file ? `/uploads/products/${req.file.filename}` : null;

    const productId = await db.transaction(async (trx) => {
      const [row] = await trx('products')
        .insert({
          product_code: product_code ?? null,
          name: name ?? null,
          category_id: category_id ?? null,
          weight: weight ?? null,
          height: height ?? null,
          width: width ?? null,
          price: 0,
          image_path,
          description: description ?? null,
          is_custom: toBoolean(is_custom),
          note: note || null,
        })
        .returning('id');

      // اضافه کردن به موجودی انبار
      await trx('product_inventory').insert({
        product_id: row.id,
        quantity: 0,
        total_weight: 0,
      });

      return row.id;
    });

    res.status(201).json({ id: productId, message: 'محصول اضافه شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const update = async (req, res) => {
  try {
    const { name, category_id, weight, height, width, description, is_custom, is_active, note } = req.body;
    const image_path = req.file ? `/uploads/products/${req.file.filename}` : undefined;

    const updates = {
      name: name ?? null,
      category_id: category_id ?? null,
      weight: weight ?? null,
      height: height ?? null,
      width: width ?? null,
      description: description ?? null,
      is_custom: toBoolean(is_custom),
      is_active: toBoolean(is_active),
      note: note || null,
    };
    if (image_path) updates.image_path = image_path;

    await db('products').where({ id: req.params.id }).update(updates);
    res.json({ message: 'محصول بروزرسانی شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getCategories = async (req, res) => {
  try {
    const rows = await db('product_categories').orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// حذف محصول (حذف نرم — چون ممکنه در سفارشات/فاکتورهای قبلی استفاده شده باشه)
const remove = async (req, res) => {
  try {
    const affectedRows = await db('products')
      .where({ id: req.params.id })
      .update({ is_active: false });
    if (!affectedRows) return res.status(404).json({ message: 'محصول یافت نشد.' });
    res.json({ message: 'محصول حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getAll, getPublic, getOne, create, update, getCategories, upload, remove };
