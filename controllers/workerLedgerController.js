const db = require('../db');

// ───────────────────────────────────────────────
// حساب دفتری کارگر: هر روز کار → مبلغ طلب، هر پرداخت → کسر از طلب
// مبلغ‌ها همیشه در سرور حساب می‌شوند (از مقدار فرستاده‌شده از مرورگر استفاده نمی‌شود)
// ───────────────────────────────────────────────

const DAY_PARTS = ['full', 'half', 'hours', 'absent'];
const num = v => (v === '' || v == null || isNaN(Number(v)) ? 0 : Number(v));
const round2 = n => Math.round(n * 100) / 100;

// محاسبه‌ی مزد روزمزد
//  full  = یک روز کامل  | half = نیم‌روز | hours = ساعتی | absent = غایب
// اگر نرخ روزانه تعریف شده باشد، روز کامل = نرخ روزانه؛ وگرنه نرخ ساعتی × ساعت‌های یک روز
// ساعتی: اگر نرخ ساعتی تعریف شده باشد ساعت × نرخ ساعتی؛ وگرنه به نسبت نرخ روزانه
const calcWage = (worker, dayPart, hours) => {
  if (!dayPart || dayPart === 'absent' || worker.work_type === 'contract') return { wage: 0, hours: 0 };
  const dayH = num(worker.day_hours) || 8;
  const daily = num(worker.daily_rate);
  const hourly = num(worker.hourly_rate);
  const fullDay = daily > 0 ? daily : hourly * dayH;

  if (dayPart === 'full') return { wage: round2(fullDay), hours: dayH };
  if (dayPart === 'half') return { wage: round2(fullDay / 2), hours: dayH / 2 };
  // hours
  const h = num(hours);
  const wage = hourly > 0 ? h * hourly : (daily > 0 ? daily * h / dayH : 0);
  return { wage: round2(wage), hours: h };
};

const getWorker = (id) =>
  db('workers')
    .select('id', 'worker_code', 'full_name', 'work_type', 'daily_rate', 'hourly_rate', 'day_hours')
    .where({ id })
    .first();

const ymd = col => db.raw("TO_CHAR(??, 'YYYY-MM-DD') AS date", [col]);

// ── خواندن اطلاعات یک روز (برای ویرایش) ──
const getDay = async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ message: 'تاریخ لازم است.' });
    const [attendance, jobs] = await Promise.all([
      db('worker_attendance')
        .select(ymd('date'), 'status', 'day_part', 'hours_worked', 'wage_amount', 'note')
        .where({ worker_id: req.params.id, date })
        .first(),
      db('worker_contract_jobs')
        .select('id', 'job_type', 'job_label', 'quantity', 'unit', 'unit_label', 'unit_price', 'amount', 'note')
        .where({ worker_id: req.params.id, work_date: date })
        .orderBy('id'),
    ]);
    res.json({ attendance: attendance || null, jobs });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ── ثبت/ویرایش کار یک روز (حضور + کارهای کانتورات + شرح کار) ──
const saveDay = async (req, res) => {
  try {
    const { worker_id, date, day_part, hours, note, jobs } = req.body;
    if (!worker_id || !date) return res.status(400).json({ message: 'کارگر و تاریخ لازم است.' });
    if (day_part && !DAY_PARTS.includes(day_part)) return res.status(400).json({ message: 'نوع روز نامعتبر است.' });

    const worker = await getWorker(worker_id);
    if (!worker) return res.status(404).json({ message: 'کارگر یافت نشد.' });

    const cleanJobs = [];
    for (const j of (Array.isArray(jobs) ? jobs : [])) {
      const quantity = num(j.quantity), unit_price = num(j.unit_price);
      if (!j.job_type) continue;
      if (quantity <= 0) return res.status(400).json({ message: 'مقدار هر کار کانتورات باید بیشتر از صفر باشد.' });
      if (unit_price < 0) return res.status(400).json({ message: 'قیمت واحد نامعتبر است.' });
      cleanJobs.push({
        job_type: String(j.job_type).slice(0, 50),
        job_label: j.job_label ? String(j.job_label).slice(0, 100) : null,
        quantity,
        unit: String(j.unit || 'kg').slice(0, 20),
        unit_label: j.unit_label ? String(j.unit_label).slice(0, 50) : null,
        unit_price,
        amount: round2(quantity * unit_price),
        note: j.note ? String(j.note).slice(0, 255) : null,
      });
    }

    await db.transaction(async (trx) => {
      // حضور / مزد روزانه
      const existing = await trx('worker_attendance')
        .select('id')
        .where({ worker_id, date })
        .first();

      if (day_part) {
        const { wage, hours: h } = calcWage(worker, day_part, hours);
        const status = day_part === 'absent' ? 'absent' : 'present';
        if (existing) {
          await trx('worker_attendance')
            .where({ id: existing.id })
            .update({ status, day_part, hours_worked: h, wage_amount: wage, note: note || null });
        } else {
          await trx('worker_attendance').insert({
            worker_id,
            date,
            status,
            day_part,
            hours_worked: h,
            wage_amount: wage,
            note: note || null,
          });
        }
      } else if (existing) {
        // فقط کانتورات: شرح کار را روی ردیف همان روز نگه می‌داریم
        await trx('worker_attendance').where({ id: existing.id }).update({ note: note || null });
      } else if (note && cleanJobs.length === 0) {
        await trx('worker_attendance').insert({
          worker_id,
          date,
          status: 'present',
          day_part: null,
          hours_worked: 0,
          wage_amount: 0,
          note,
        });
      }

      // کارهای کانتورات: جایگزین کل لیست آن روز
      await trx('worker_contract_jobs').where({ worker_id, work_date: date }).del();
      if (cleanJobs.length) {
        await trx('worker_contract_jobs').insert(
          cleanJobs.map(j => ({ worker_id, work_date: date, ...j }))
        );
      }
    });

    res.json({ message: 'کار روز ثبت شد.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'خطای سرور.' });
  }
};

// ── حذف کامل یک روز ──
const deleteDay = async (req, res) => {
  try {
    const { date } = req.query;
    if (!date) return res.status(400).json({ message: 'تاریخ لازم است.' });
    await db.transaction(async (trx) => {
      await trx('worker_attendance').where({ worker_id: req.params.id, date }).del();
      await trx('worker_contract_jobs').where({ worker_id: req.params.id, work_date: date }).del();
    });
    res.json({ message: 'ثبت آن روز حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ── حذف یک پرداخت/مساعده ──
const deletePayment = async (req, res) => {
  try {
    await db('worker_advances')
      .where({ id: req.params.paymentId, worker_id: req.params.id })
      .del();
    res.json({ message: 'حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const sumBefore = async (table, dateCol, amountCol, workerId, from) => {
  const row = await db(table)
    .where({ worker_id: workerId })
    .andWhere(dateCol, '<', from)
    .select(db.raw('COALESCE(SUM(??), 0) AS s', [amountCol]))
    .first();
  return Number(row.s);
};

// ── ساخت دفتر حساب برای یک بازه ──
const buildLedger = async (workerId, from, to) => {
  const worker = await getWorker(workerId);
  if (!worker) return null;

  const [earnedWagesBefore, earnedJobsBefore, givenBefore, att, jobs, payments] = await Promise.all([
    sumBefore('worker_attendance', 'date', 'wage_amount', workerId, from),
    sumBefore('worker_contract_jobs', 'work_date', 'amount', workerId, from),
    sumBefore('worker_advances', 'date', 'amount', workerId, from),
    db('worker_attendance')
      .select(ymd('date'), 'status', 'day_part', 'hours_worked', 'wage_amount', 'note')
      .where({ worker_id: workerId })
      .whereBetween('date', [from, to])
      .orderBy('date'),
    db('worker_contract_jobs')
      .select(ymd('work_date'), 'job_type', 'job_label', 'quantity', 'unit', 'unit_label', 'unit_price', 'amount')
      .where({ worker_id: workerId })
      .whereBetween('work_date', [from, to])
      .orderBy(['work_date', 'id']),
    db('worker_advances')
      .select('id', 'amount', ymd('date'), 'note', 'kind')
      .where({ worker_id: workerId })
      .whereBetween('date', [from, to])
      .orderBy(['date', 'id']),
  ]);

  const earnedBefore = earnedWagesBefore + earnedJobsBefore;

  const byDate = {};
  const day = d => (byDate[d] ||= { date: d, day_part: null, status: null, hours_worked: 0, wage_amount: 0, note: null, jobs: [], contract_amount: 0 });
  att.forEach(a => Object.assign(day(a.date), {
    day_part: a.day_part, status: a.status, hours_worked: Number(a.hours_worked || 0),
    wage_amount: Number(a.wage_amount || 0), note: a.note,
  }));
  jobs.forEach(j => { const d = day(j.date); d.jobs.push(j); d.contract_amount += Number(j.amount); });
  const days = Object.values(byDate)
    .map(d => ({ ...d, total: round2(d.wage_amount + d.contract_amount) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const earned = round2(days.reduce((s, d) => s + d.total, 0));
  const given = round2(payments.reduce((s, p) => s + Number(p.amount), 0));
  return {
    worker, from, to,
    opening_balance: round2(earnedBefore - givenBefore),
    days, payments,
    totals: { earned, given, closing_balance: round2(earnedBefore - givenBefore + earned - given) },
  };
};

const validRange = (req) => {
  const { from, to } = req.query;
  return from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) ? { from, to } : null;
};

// ── دفتر حساب یک کارگر (مدیر) ──
const getLedger = async (req, res) => {
  try {
    const r = validRange(req);
    if (!r) return res.status(400).json({ message: 'بازه‌ی تاریخ نامعتبر است.' });
    const data = await buildLedger(req.params.id, r.from, r.to);
    if (!data) return res.status(404).json({ message: 'کارگر یافت نشد.' });
    res.json(data);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ── دفتر حساب خودِ کارگر (فقط پرونده‌ی متصل به همین حساب) ──
const getMyLedger = async (req, res) => {
  try {
    const r = validRange(req);
    if (!r) return res.status(400).json({ message: 'بازه‌ی تاریخ نامعتبر است.' });
    const worker = await db('workers').select('id').where({ user_id: req.user.id }).first();
    if (!worker) {
      return res.status(404).json({
        message: 'حساب شما هنوز به پرونده‌ی کارگری وصل نشده. لطفاً به مدیر کارخانه بگویید این کار را انجام دهد.'
      });
    }
    res.json(await buildLedger(worker.id, r.from, r.to));
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getDay, saveDay, deleteDay, deletePayment, getLedger, getMyLedger };
