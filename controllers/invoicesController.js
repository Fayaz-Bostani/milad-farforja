const db = require('../db');
const QRCode = require('qrcode');
const { nextNumber } = require('../utils/numbering');
const toBoolean = require('../utils/boolean');

const buildInvoiceItemRows = (invoiceId, items, requireName = false) => {
  const rows = [];
  for (let i = 0; i < 20; i++) {
    const item = items?.[i];
    if (!item || (requireName && !item.item_name)) continue;
    rows.push({
      invoice_id: invoiceId,
      row_number: i + 1,
      item_name: item.item_name || null,
      specifications: item.specifications || null,
      weight: item.weight || null,
      quantity: item.quantity || null,
      unit_price: item.unit_price || null,
      total_price: item.total_price || null,
    });
  }
  return rows;
};

const getAll = async (req, res) => {
  try {
    const rows = await db('invoices as i')
      .leftJoin('customers as c', 'i.customer_id', 'c.id')
      .select('i.*', db.raw('COALESCE(c.name, i.customer_name_text) as customer_name'))
      .orderBy('i.date', 'desc');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const getOne = async (req, res) => {
  try {
    const invoice = await db('invoices as i')
      .leftJoin('customers as c', 'i.customer_id', 'c.id')
      .select(
        'i.*',
        db.raw('COALESCE(c.name, i.customer_name_text) as customer_name'),
        'c.phone as customer_phone'
      )
      .where('i.id', req.params.id)
      .first();
    if (!invoice) return res.status(404).json({ message: 'فاکتور یافت نشد.' });

    const items = await db('invoice_items')
      .where({ invoice_id: req.params.id })
      .orderBy('row_number');

    res.json({ invoice, items });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const create = async (req, res) => {
  try {
    const {
      bill_number: rawBill, customer_id, customer_name_text, order_id, date,
      factory_name, factory_address, factory_phone,
      notes, items,
      total_quantity, total_weight,          // اگه فرستاده نشن، خودکار از آیتم‌ها حساب می‌شن
      show_total_weight, show_total_quantity, // اختیاری بودن نمایش این دوتا توی چاپ
    } = req.body;

    // مشتری: یا از لیست (customer_id) یا نام آزاد؛ یکی از این دو حتماً لازم است
    const nameText = (customer_name_text || '').trim();
    if (!customer_id && !nameText) {
      return res.status(400).json({ message: 'مشتری را از لیست انتخاب کنید یا نام او را بنویسید.' });
    }

    const validItems = (items || []).filter(i => i.item_name);
    const autoTotalWeight = validItems.reduce((s, i) => s + (parseFloat(i.weight) || 0), 0);
    const total_amount = validItems.reduce((s, i) => s + (parseFloat(i.total_price) || 0), 0);

    const finalTotalQuantity = (total_quantity !== undefined && total_quantity !== null && total_quantity !== '')
      ? String(total_quantity) : null;
    const finalTotalWeight = (total_weight !== undefined && total_weight !== null && total_weight !== '')
      ? total_weight : autoTotalWeight;

    const { invoiceId, bill_number } = await db.transaction(async (trx) => {
      // شماره بل: دستی یا خودکار (اگر خالی بود، شمارهٔ بعدی)
      const resolvedBill = (rawBill !== undefined && rawBill !== null && String(rawBill).trim() !== '')
        ? String(rawBill).trim() : await nextNumber('invoices', trx);

      // ساخت QR Code (لینک کاتالوگ) + مقادیر پیش‌فرض کارخانه از جدول settings
      const settings = await trx('settings')
        .select('setting_key', 'setting_value')
        .whereIn('setting_key', ['catalog_url', 'factory_phone', 'factory_name', 'factory_address']);
      const settingsMap = Object.fromEntries(settings.map(s => [s.setting_key, s.setting_value]));

      // Normalize optional fields before passing them to PostgreSQL.
      const finalFactoryName = factory_name || settingsMap.factory_name || 'کارخانه میلاد فرفورژه';
      const finalFactoryAddress = factory_address || settingsMap.factory_address || null;
      const finalFactoryPhone = factory_phone || settingsMap.factory_phone || null;

      const qrData = JSON.stringify({
        factory: finalFactoryName,
        phone: finalFactoryPhone,
        catalog: settingsMap.catalog_url || '',
      });
      const qrImage = await QRCode.toDataURL(qrData);

      const [row] = await trx('invoices')
        .insert({
          bill_number: resolvedBill,
          customer_id: customer_id || null,
          customer_name_text: customer_id ? null : nameText,
          order_id: order_id || null,
          date: date ?? null,
          factory_name: finalFactoryName,
          factory_address: finalFactoryAddress,
          factory_phone: finalFactoryPhone,
          total_quantity: finalTotalQuantity,
          total_weight: finalTotalWeight,
          total_amount,
          notes: notes || null,
          qr_data: qrImage,
          show_total_weight: show_total_weight == null ? true : toBoolean(show_total_weight),
          show_total_quantity: show_total_quantity == null ? true : toBoolean(show_total_quantity),
        })
        .returning('id');

      const itemRows = buildInvoiceItemRows(row.id, items, false);
      if (itemRows.length) {
        await trx('invoice_items').insert(itemRows);
      }

      return { invoiceId: row.id, bill_number: resolvedBill };
    });

    res.status(201).json({ id: invoiceId, bill_number, message: 'فاکتور ثبت شد.' });
  } catch (err) {
    console.error(err);
    if (err.code === '23505') return res.status(400).json({ message: 'این شمارهٔ بل قبلاً استفاده شده است.' });
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// ویرایش فاکتور — کل اقلام قبلی پاک و دوباره نوشته می‌شن
const update = async (req, res) => {
  try {
    const invoiceId = req.params.id;
    const {
      bill_number: rawBill, customer_id, customer_name_text, order_id, date, notes, items,
      total_quantity, total_weight, show_total_weight, show_total_quantity,
    } = req.body;

    const nameText = (customer_name_text || '').trim();
    if (!customer_id && !nameText) {
      return res.status(400).json({ message: 'مشتری را از لیست انتخاب کنید یا نام او را بنویسید.' });
    }

    const validItems = (items || []).filter(i => i.item_name);
    const autoTotalWeight = validItems.reduce((s, i) => s + (parseFloat(i.weight) || 0), 0);
    const total_amount = validItems.reduce((s, i) => s + (parseFloat(i.total_price) || 0), 0);
    const finalTotalQuantity = (total_quantity !== undefined && total_quantity !== null && total_quantity !== '')
      ? String(total_quantity) : null;
    const finalTotalWeight = (total_weight !== undefined && total_weight !== null && total_weight !== '')
      ? total_weight : autoTotalWeight;

    const updated = await db.transaction(async (trx) => {
      const bill_number = (rawBill !== undefined && rawBill !== null && String(rawBill).trim() !== '')
        ? String(rawBill).trim() : await nextNumber('invoices', trx);

      const affectedRows = await trx('invoices')
        .where({ id: invoiceId })
        .update({
          bill_number,
          customer_id: customer_id || null,
          customer_name_text: customer_id ? null : nameText,
          order_id: order_id || null,
          date: date ?? null,
          notes: notes || null,
          total_quantity: finalTotalQuantity,
          total_weight: finalTotalWeight,
          total_amount,
          show_total_weight: show_total_weight == null ? true : toBoolean(show_total_weight),
          show_total_quantity: show_total_quantity == null ? true : toBoolean(show_total_quantity),
        });
      if (!affectedRows) return false;

      await trx('invoice_items').where({ invoice_id: invoiceId }).del();
      const itemRows = buildInvoiceItemRows(invoiceId, items, true);
      if (itemRows.length) {
        await trx('invoice_items').insert(itemRows);
      }
      return true;
    });

    if (!updated) return res.status(404).json({ message: 'فاکتور یافت نشد.' });
    res.json({ message: 'فاکتور بروزرسانی شد.' });
  } catch (err) {
    console.error(err);
    if (err.code === '23505') return res.status(400).json({ message: 'این شمارهٔ بل قبلاً استفاده شده است.' });
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// حذف فاکتور
const remove = async (req, res) => {
  try {
    const affectedRows = await db('invoices').where({ id: req.params.id }).del();
    if (!affectedRows) return res.status(404).json({ message: 'فاکتور یافت نشد.' });
    res.json({ message: 'فاکتور حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// شمارهٔ پیشنهادی بعدی برای فرم فاکتور جدید
const getNextNumber = async (req, res) => {
  try { res.json({ next: await nextNumber('invoices') }); }
  catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getAll, getOne, create, update, remove, getNextNumber };
