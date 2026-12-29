const db = require('../db');

const getAll = async (req, res) => {
  try {
    const rows = await db('customers').orderBy('name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getOne = async (req, res) => {
  try {
    const { id } = req.params;
    const customer = await db('customers').where({ id }).first();
    if (!customer) return res.status(404).json({ message: 'مشتری یافت نشد.' });

    // سفارشات، فاکتورها، پرداخت‌ها و مجموع خرید
    const [orders, invoices, payments, totals, paid] = await Promise.all([
      db('orders')
        .select('id', 'order_number', 'bill_number', 'order_date', 'delivery_date', 'status')
        .where({ customer_id: id })
        .orderBy('order_date', 'desc'),
      db('invoices')
        .select('id', 'bill_number', 'date', 'total_amount')
        .where({ customer_id: id })
        .orderBy('date', 'desc'),
      db('customer_payments')
        .where({ customer_id: id })
        .orderBy('date', 'desc'),
      db('invoices')
        .where({ customer_id: id })
        .select(db.raw('COALESCE(SUM(total_amount), 0) AS total_purchases'))
        .first(),
      db('customer_payments')
        .where({ customer_id: id })
        .select(db.raw('COALESCE(SUM(amount), 0) AS total_paid'))
        .first(),
    ]);

    const totalPurchases = totals.total_purchases;
    const totalPaid = paid.total_paid;

    res.json({
      customer,
      orders,
      invoices,
      payments,
      financial: {
        total_purchases: totalPurchases,
        total_paid: totalPaid,
        balance: totalPurchases - totalPaid,  // مثبت = بدهی، منفی = طلب
      }
    });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const create = async (req, res) => {
  try {
    const { customer_code, name, phone, address, user_id } = req.body;
    const [row] = await db('customers')
      .insert({
        customer_code: customer_code ?? null,
        name: name ?? null,
        phone: phone ?? null,
        address: address ?? null,
        user_id: user_id || null,
      })
      .returning('id');
    res.status(201).json({ id: row.id, message: 'مشتری اضافه شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const update = async (req, res) => {
  try {
    const { customer_code, name, phone, address } = req.body;
    await db('customers')
      .where({ id: req.params.id })
      .update({
        customer_code: customer_code ?? null,
        name: name ?? null,
        phone: phone ?? null,
        address: address ?? null,
      });
    res.json({ message: 'مشتری بروزرسانی شد.' });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ message: 'این کد مشتری قبلاً برای یک مشتری دیگر ثبت شده. یه کد دیگه انتخاب کن.' });
    }
    console.error(err); res.status(500).json({ message: 'خطای سرور.' });
  }
};

// ثبت پرداخت مشتری
const addPayment = async (req, res) => {
  try {
    const { customer_id, invoice_id, amount, date, note } = req.body;
    await db('customer_payments').insert({
      customer_id: customer_id ?? null,
      invoice_id: invoice_id || null,
      amount: amount ?? null,
      date: date ?? null,
      note: note ?? null,
    });
    res.status(201).json({ message: 'پرداخت ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// بررسی سابقه‌ی مشتری (سفارش/فاکتور/پرداخت)
const getUsage = async (req, res) => {
  try {
    const id = req.params.id;
    const [ord, inv, pay] = await Promise.all([
      db('orders').where({ customer_id: id }).count('* as c').first(),
      db('invoices').where({ customer_id: id }).count('* as c').first(),
      db('customer_payments').where({ customer_id: id }).count('* as c').first(),
    ]);
    const counts = { سفارش: ord.c, فاکتور: inv.c, پرداخت: pay.c };
    res.json({ hasHistory: (ord.c + inv.c + pay.c) > 0, counts });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// حذف مشتری — همراه با سفارش‌ها، فاکتورها و پرداخت‌های مرتبطش (بعد از تأیید کاربر)
const remove = async (req, res) => {
  try {
    const id = req.params.id;
    const deleted = await db.transaction(async (trx) => {
      await trx('customer_payments').where({ customer_id: id }).del();
      await trx('invoices').where({ customer_id: id }).del();   // invoice_items با CASCADE خودکار پاک می‌شن
      await trx('orders').where({ customer_id: id }).del();     // order_items با CASCADE خودکار پاک می‌شن
      return trx('customers').where({ id }).del();
    });
    if (!deleted) return res.status(404).json({ message: 'مشتری یافت نشد.' });
    res.json({ message: 'مشتری حذف شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

module.exports = { getAll, getOne, create, update, addPayment, remove, getUsage };
