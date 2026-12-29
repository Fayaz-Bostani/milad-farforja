const db = require('../db');

// مواد اولیه
const getRawMaterials = async (req, res) => {
  try {
    const rows = await db('raw_materials').orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const addRawMaterial = async (req, res) => {
  try {
    const { name, stock, unit, min_stock } = req.body;
    const [row] = await db('raw_materials')
      .insert({
        name: name ?? null,
        stock: stock || 0,
        unit: unit ?? null,
        min_stock: min_stock || 0,
      })
      .returning('id');
    res.status(201).json({ id: row.id, message: 'ماده اولیه اضافه شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const updateRawMaterial = async (req, res) => {
  try {
    const { name, stock, unit, min_stock } = req.body;
    await db('raw_materials')
      .where({ id: req.params.id })
      .update({
        name: name ?? null,
        stock: stock ?? null,
        unit: unit ?? null,
        min_stock: min_stock ?? null,
      });
    res.json({ message: 'ماده اولیه بروزرسانی شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// تغییر موجودی ماده اولیه (ورود یا مصرف)
const logRawMaterial = async (req, res) => {
  try {
    const { material_id, change_amount, reason, date } = req.body;
    const newStock = await db.transaction(async (trx) => {
      const mat = await trx('raw_materials').select('stock').where({ id: material_id }).first();
      const updatedStock = parseFloat(mat.stock) + parseFloat(change_amount);

      await trx('raw_materials').where({ id: material_id }).update({ stock: updatedStock });
      await trx('raw_material_logs').insert({
        material_id: material_id ?? null,
        change_amount: change_amount ?? null,
        balance_after: updatedStock,
        reason: reason ?? null,
        date: date ?? null,
      });
      return updatedStock;
    });

    res.json({ message: 'موجودی بروزرسانی شد.', new_stock: newStock });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// موجودی محصولات آماده
const getProductInventory = async (req, res) => {
  try {
    const rows = await db('products as p')
      .leftJoin('product_inventory as pi', 'pi.product_id', 'p.id')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select(
        'p.id as product_id',
        'p.name',
        'p.product_code',
        'c.name as category_name',
        db.raw('COALESCE(pi.quantity, 0) as quantity'),
        db.raw('COALESCE(pi.total_weight, 0) as total_weight')
      )
      .where('p.is_active', true)
      .orderBy('p.name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const updateProductInventory = async (req, res) => {
  try {
    const { product_id, quantity, total_weight } = req.body;
    // upsert: اگه ردیفی برای این محصول نبود بسازش، بود آپدیتش کن
    await db('product_inventory')
      .insert({
        product_id: product_id ?? null,
        quantity: quantity || 0,
        total_weight: total_weight || 0,
      })
      .onConflict('product_id')
      .merge(['quantity', 'total_weight']);
    res.json({ message: 'موجودی محصول بروزرسانی شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// مواد رو به اتمام (کمتر از حداقل)
const getLowStock = async (req, res) => {
  try {
    const rows = await db('raw_materials')
      .where('stock', '<=', db.ref('min_stock'))
      .orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// بررسی سابقه‌ی تراکنش برای ماده اولیه
const getUsageRawMaterial = async (req, res) => {
  try {
    const log = await db('raw_material_logs')
      .where({ material_id: req.params.id })
      .count('* as c')
      .first();
    res.json({ hasHistory: log.c > 0, counts: { 'تراکنش انبار': log.c } });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// حذف ماده اولیه — همراه با سابقه‌ی تراکنش‌هاش
const removeRawMaterial = async (req, res) => {
  try {
    const id = req.params.id;
    const deleted = await db.transaction(async (trx) => {
      await trx('raw_material_logs').where({ material_id: id }).del();
      return trx('raw_materials').where({ id }).del();
    });
    if (!deleted) return res.status(404).json({ message: 'ماده اولیه یافت نشد.' });
    res.json({ message: 'ماده اولیه حذف شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

module.exports = {
  getRawMaterials, addRawMaterial, updateRawMaterial, logRawMaterial,
  getProductInventory, updateProductInventory, getLowStock, removeRawMaterial, getUsageRawMaterial
};
