const db = require('../db');
const { nextNumber } = require('../utils/numbering');

// پیدا کردن رکورد مشتری متصل به این حساب کاربری
const getLinkedCustomer = (userId) =>
  db('customers').where({ user_id: userId }).first();

// خلاصه وضعیت مالی + سفارش‌ها + فاکتورها + پرداخت‌های خودِ مشتری
const getMyAccount = async (req, res) => {
  try {
    const customer = await getLinkedCustomer(req.user.id);
    if (!customer) {
      return res.status(404).json({
        message: 'حساب شما هنوز به هیچ پرونده مشتری وصل نشده. لطفاً با کارخانه تماس بگیرید تا این کار انجام شود.'
      });
    }

    const [orders, invoices, payments] = await Promise.all([
      db('orders').where({ customer_id: customer.id }).orderBy('created_at', 'desc'),
      db('invoices').where({ customer_id: customer.id }).orderBy('date', 'desc'),
      db('customer_payments').where({ customer_id: customer.id }).orderBy('date', 'desc'),
    ]);

    const total_purchases = invoices.reduce((s, i) => s + Number(i.total_amount), 0);
    const total_paid = payments.reduce((s, p) => s + Number(p.amount), 0);
    const balance = total_purchases - total_paid; // مثبت = بدهکار، منفی = طلبکار

    res.json({
      customer,
      orders,
      invoices,
      payments,
      financial: { total_purchases, total_paid, balance }
    });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// لیست محصولات برای انتخاب (همون کاتالوگ عمومی، ولی برای فرم سفارش)
const getCatalogForOrder = async (req, res) => {
  try {
    const rows = await db('products')
      .select('id', 'product_code', 'name', 'category_id', 'weight', 'image_path')
      .where({ is_active: true })
      .orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ثبت سفارش توسط خود مشتری از روی کاتالوگ
const createMyOrder = async (req, res) => {
  try {
    const customer = await getLinkedCustomer(req.user.id);
    if (!customer) {
      return res.status(404).json({ message: 'حساب شما هنوز به هیچ پرونده مشتری وصل نشده. لطفاً با کارخانه تماس بگیرید.' });
    }

    const { items, note } = req.body;
    if (!items || !items.length) {
      return res.status(400).json({ message: 'حداقل یک محصول انتخاب کنید.' });
    }

    const { orderId, orderNumber } = await db.transaction(async (trx) => {
      const resolvedOrderNumber = await nextNumber('orders', trx); // همان شماره‌گذاری خودکار سفارش‌های دستی
      const [row] = await trx('orders')
        .insert({
          order_number: resolvedOrderNumber,
          customer_id: customer.id,
          order_date: trx.fn.now(),
          status: 'registered',
          source: 'customer',
          note: note || null,
        })
        .returning('id');

      await trx('order_items').insert(
        items.map((item) => ({
          order_id: row.id,
          product_id: item.product_id ?? null,
          description: item.description || null,
          quantity: item.quantity || 1,
          note: item.note || null,
        }))
      );

      return { orderId: row.id, orderNumber: resolvedOrderNumber };
    });

    // اعلان برای مدیر (اگر جدول اعلان‌ها مشکل داشت، ثبت سفارش خراب نمی‌شود)
    try {
      await db('notifications').insert({
        type: 'new_order',
        message: `شما یک سفارش تازه از ${customer.name} دریافت کردید`,
        order_id: orderId,
      });
    } catch (e) { console.error('notification failed:', e.message); }

    res.status(201).json({ id: orderId, order_number: orderNumber, message: 'سفارش شما با موفقیت ثبت شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// یک فاکتور مشخص، فقط اگر مال همین مشتری باشد (برای دیدن و چاپ توسط خود مشتری)
const getMyInvoice = async (req, res) => {
  try {
    const customer = await getLinkedCustomer(req.user.id);
    if (!customer) return res.status(404).json({ message: 'حساب شما هنوز به هیچ پرونده مشتری وصل نشده.' });

    const invoice = await db('invoices as i')
      .leftJoin('customers as c', 'i.customer_id', 'c.id')
      .select('i.*', 'c.name as customer_name')
      .where({ 'i.id': req.params.id, 'i.customer_id': customer.id })
      .first();
    if (!invoice) return res.status(404).json({ message: 'فاکتور یافت نشد.' });

    const items = await db('invoice_items')
      .where({ invoice_id: req.params.id })
      .orderBy('row_number');
    res.json({ invoice, items });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// موجودی انبار برای مشتری: فقط «موجود» یا «ناموجود» (ناموجود فقط وقتی تعداد صفر باشد)
// تعداد دقیق هرگز به مشتری فرستاده نمی‌شود
const getMyStock = async (req, res) => {
  try {
    const rows = await db('products as p')
      .leftJoin('product_inventory as pi', 'pi.product_id', 'p.id')
      .leftJoin('product_categories as c', 'p.category_id', 'c.id')
      .select(
        'p.id',
        'p.product_code',
        'p.name',
        'p.image_path',
        'c.name as category_name',
        db.raw('COALESCE(pi.quantity, 0) AS q')
      )
      .where('p.is_active', true)
      .orderBy('p.name');
    res.json(rows.map(r => ({
      id: r.id, product_code: r.product_code, name: r.name, image_path: r.image_path,
      category_name: r.category_name, available: Number(r.q) > 0,
    })));
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getMyAccount, getMyInvoice, getCatalogForOrder, createMyOrder, getMyStock };
