const db = require('../db');

// لیست کارگران
const getAll = async (req, res) => {
  try {
    const rows = await db('workers').orderBy('full_name');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// اطلاعات یک کارگر
const getOne = async (req, res) => {
  try {
    const worker = await db('workers').where({ id: req.params.id }).first();
    if (!worker) return res.status(404).json({ message: 'کارگر یافت نشد.' });
    res.json(worker);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// افزودن کارگر
const create = async (req, res) => {
  try {
    const { worker_code, full_name, phone, address, start_date, status, work_type, hourly_rate, daily_rate, day_hours } = req.body;
    const [row] = await db('workers')
      .insert({
        worker_code: worker_code ?? null,
        full_name: full_name ?? null,
        phone: phone ?? null,
        address: address ?? null,
        start_date: start_date ?? null,
        status: status || 'active',
        work_type: work_type || 'daily',
        hourly_rate: hourly_rate || 0,
        daily_rate: daily_rate || 0,
        day_hours: day_hours || 8,
      })
      .returning('id');
    res.status(201).json({ id: row.id, message: 'کارگر اضافه شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ویرایش کارگر
const update = async (req, res) => {
  try {
    const { full_name, phone, address, status, work_type, hourly_rate, daily_rate, day_hours } = req.body;
    await db('workers')
      .where({ id: req.params.id })
      .update({
        full_name: full_name ?? null,
        phone: phone ?? null,
        address: address ?? null,
        status: status ?? null,
        work_type: work_type ?? null,
        hourly_rate: hourly_rate ?? null,
        daily_rate: daily_rate ?? null,
        day_hours: day_hours || 8,
      });
    res.json({ message: 'کارگر بروزرسانی شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ثبت حضور و غیاب
const logAttendance = async (req, res) => {
  try {
    const { worker_id, date, status, hours_worked, note } = req.body;
    await db('worker_attendance')
      .insert({
        worker_id: worker_id ?? null,
        date: date ?? null,
        status: status ?? null,
        hours_worked: hours_worked || 0,
        note: note ?? null,
      })
      .onConflict(['worker_id', 'date'])
      .merge(['status', 'hours_worked', 'note']);
    res.json({ message: 'حضور و غیاب ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// گرفتن حضور و غیاب کارگر
const getAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { from, to } = req.query;
    const rows = await db('worker_attendance')
      .where({ worker_id: id })
      .modify((qb) => {
        if (from) qb.where('date', '>=', from);
        if (to) qb.where('date', '<=', to);
      })
      .orderBy('date', 'desc');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ثبت مساعده
const addAdvance = async (req, res) => {
  try {
    const { worker_id, amount, date, note, kind } = req.body;
    if (!(Number(amount) > 0)) return res.status(400).json({ message: 'مبلغ باید بیشتر از صفر باشد.' });
    await db('worker_advances').insert({
      worker_id: worker_id ?? null,
      amount,
      date: date ?? null,
      note: note ?? null,
      kind: kind === 'payment' ? 'payment' : 'advance',
    });
    res.status(201).json({ message: 'پرداخت ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ثبت پرداخت حقوق
const addPayment = async (req, res) => {
  try {
    const { worker_id, period_start, period_end, total_hours, total_salary, advance_paid, lunch_cost, debt, net_payable, note } = req.body;
    await db('worker_payments').insert({
      worker_id: worker_id ?? null,
      period_start: period_start ?? null,
      period_end: period_end ?? null,
      total_hours: total_hours || 0,
      total_salary: total_salary || 0,
      advance_paid: advance_paid || 0,
      lunch_cost: lunch_cost || 0,
      debt: debt || 0,
      net_payable: net_payable || 0,
      note: note ?? null,
    });
    res.status(201).json({ message: 'حقوق ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// گزارش کارگر
const getReport = async (req, res) => {
  try {
    const { id } = req.params;
    const from = req.query.from || '2000-01-01';
    const to = req.query.to || '2100-01-01';

    const worker = await db('workers').where({ id }).first();
    if (!worker) return res.status(404).json({ message: 'کارگر یافت نشد.' });

    const [attendanceSummary, attendanceList, advancesList, paymentsList] = await Promise.all([
      db('worker_attendance')
        .where({ worker_id: id })
        .whereBetween('date', [from, to])
        .select(
          db.raw('COUNT(*) as total_days'),
          db.raw("SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present_days"),
          db.raw("SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent_days"),
          db.raw('SUM(hours_worked) as total_hours')
        )
        .first(),
      db('worker_attendance')
        .where({ worker_id: id })
        .whereBetween('date', [from, to])
        .orderBy('date', 'desc'),
      db('worker_advances')
        .where({ worker_id: id })
        .whereBetween('date', [from, to])
        .orderBy('date', 'desc'),
      db('worker_payments')
        .where({ worker_id: id })
        .where('period_start', '>=', from)
        .where('period_end', '<=', to)
        .orderBy('period_start', 'desc'),
    ]);

    const total_advances = advancesList.reduce((s, a) => s + Number(a.amount), 0);

    res.json({
      worker,
      attendance_summary: attendanceSummary,
      attendance_list: attendanceList,
      advances_list: advancesList,
      payments_list: paymentsList,
      total_advances,
    });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// بررسی اینکه آیا این کارگر سابقه (حضور/فعالیت/حقوق/مساعده) داره یا نه
const getUsage = async (req, res) => {
  try {
    const id = req.params.id;
    const [att, act, pay, adv] = await Promise.all([
      db('worker_attendance').where({ worker_id: id }).count('* as c').first(),
      db('worker_activities').where({ worker_id: id }).count('* as c').first(),
      db('worker_payments').where({ worker_id: id }).count('* as c').first(),
      db('worker_advances').where({ worker_id: id }).count('* as c').first(),
    ]);
    const counts = { حضور: att.c, فعالیت: act.c, حقوق: pay.c, مساعده: adv.c };
    const total = att.c + act.c + pay.c + adv.c;
    res.json({ hasHistory: total > 0, counts });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// حذف کارگر — همراه با تمام سوابق مرتبطش (بعد از تأیید کاربر توی فرانت‌اند)
const remove = async (req, res) => {
  try {
    const id = req.params.id;
    const deleted = await db.transaction(async (trx) => {
      await trx('worker_contract_jobs').where({ worker_id: id }).del();
      await trx('worker_attendance').where({ worker_id: id }).del();
      await trx('worker_activities').where({ worker_id: id }).del();
      await trx('worker_payments').where({ worker_id: id }).del();
      await trx('worker_advances').where({ worker_id: id }).del();
      return trx('workers').where({ id }).del();
    });
    if (!deleted) return res.status(404).json({ message: 'کارگر یافت نشد.' });
    res.json({ message: 'کارگر حذف شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

module.exports = { getAll, getOne, create, update, logAttendance, getAttendance, addAdvance, addPayment, getReport, remove, getUsage };
