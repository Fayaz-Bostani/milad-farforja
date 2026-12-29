const db = require('../db');
const { nextNumber } = require('../utils/numbering');
const multer = require('multer');
const path = require('path');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/orders/'),
  filename:    (req, file, cb) => cb(null, Date.now() + path.extname(file.originalname)),
});
const upload = multer({ storage });

const getAll = async (req, res) => {
  try {
    const { status } = req.query;
    const rows = await db('orders as o')
      .leftJoin('customers as c', 'o.customer_id', 'c.id')
      .select('o.*', 'c.name as customer_name')
      .modify((qb) => {
        if (status) qb.where('o.status', status);
      })
      .orderBy('o.created_at', 'desc');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getOne = async (req, res) => {
  try {
    const order = await db('orders as o')
      .leftJoin('customers as c', 'o.customer_id', 'c.id')
      .select('o.*', 'c.name as customer_name', 'c.phone as customer_phone')
      .where('o.id', req.params.id)
      .first();
    if (!order) return res.status(404).json({ message: 'سفارش یافت نشد.' });

    const items = await db('order_items as oi')
      .leftJoin('products as p', 'oi.product_id', 'p.id')
      .select('oi.*', 'p.name as product_name')
      .where('oi.order_id', req.params.id);

    res.json({ order, items });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const create = async (req, res) => {
  try {
    const { order_number: rawOrderNumber, bill_number, customer_id, order_date, delivery_date, note, extra_notes, items } = req.body;
    const sample_image = req.files?.sample_image?.[0]?.filename
      ? `/uploads/orders/${req.files.sample_image[0].filename}` : null;
    const design_file = req.files?.design_file?.[0]?.filename
      ? `/uploads/orders/${req.files.design_file[0].filename}` : null;

    const orderId = await db.transaction(async (trx) => {
      // اگر شماره سفارش خالی بود، خودکار شمارهٔ بعدی داده می‌شود؛ اگر دستی نوشته شده بود همان می‌ماند
      const order_number = (rawOrderNumber !== undefined && rawOrderNumber !== null && String(rawOrderNumber).trim() !== '')
        ? String(rawOrderNumber).trim() : await nextNumber('orders', trx);

      const [row] = await trx('orders')
        .insert({
          order_number,
          bill_number: bill_number || null,
          customer_id: customer_id ?? null,
          order_date: order_date ?? null,
          delivery_date: delivery_date || null,
          note: note || null,
          extra_notes: extra_notes || null,
          sample_image,
          design_file,
        })
        .returning('id');

      if (items && items.length) {
        await trx('order_items').insert(
          items.map((item) => ({
            order_id: row.id,
            product_id: item.product_id || null,
            description: item.description ?? null,
            quantity: item.quantity || 1,
            weight: item.weight || 0,
            unit_price: item.unit_price || 0,
            total_price: item.total_price || 0,
            note: item.note ?? null,
          }))
        );
      }

      return row.id;
    });

    res.status(201).json({ id: orderId, message: 'سفارش ثبت شد.' });
  } catch (err) {
    console.error(err);
    if (err.code === '23505') return res.status(400).json({ message: 'این شمارهٔ سفارش قبلاً استفاده شده است.' });
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// شمارهٔ پیشنهادی بعدی برای فرم سفارش جدید
const getNextNumber = async (req, res) => {
  try { res.json({ next: await nextNumber('orders') }); }
  catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const updateStatus = async (req, res) => {
  try {
    const { status } = req.body;
    await db('orders').where({ id: req.params.id }).update({ status: status ?? null });
    res.json({ message: 'وضعیت سفارش بروزرسانی شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// بررسی سابقه‌ی سفارش (آیا فاکتوری بهش وصله؟)
const getUsage = async (req, res) => {
  try {
    const inv = await db('invoices').where({ order_id: req.params.id }).count('* as c').first();
    res.json({ hasHistory: inv.c > 0, counts: { فاکتور: inv.c } });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// حذف سفارش — اقلام سفارش خودکار پاک می‌شن (CASCADE)، فاکتورهای مرتبط فقط لینکشون به سفارش قطع می‌شه (خود فاکتور می‌مونه)
const remove = async (req, res) => {
  try {
    const affectedRows = await db('orders').where({ id: req.params.id }).del();
    if (!affectedRows) return res.status(404).json({ message: 'سفارش یافت نشد.' });
    res.json({ message: 'سفارش حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getNextNumber, getAll, getOne, create, updateStatus, upload, remove, getUsage };
