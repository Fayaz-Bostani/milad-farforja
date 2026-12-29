const db = require('../db');

// پنل خودِ کارگر: فقط اطلاعات پرونده‌ی متصل به همین حساب
const getMyPanel = async (req, res) => {
  try {
    const worker = await db('workers')
      .select('id', 'worker_code', 'full_name', 'phone', 'start_date', 'status', 'work_type', 'hourly_rate', 'daily_rate')
      .where({ user_id: req.user.id })
      .first();
    if (!worker) {
      return res.status(404).json({
        message: 'حساب شما هنوز به پرونده‌ی کارگری وصل نشده. لطفاً به مدیر کارخانه بگویید این کار را انجام دهد.'
      });
    }

    const [attendance, advances, payments] = await Promise.all([
      db('worker_attendance')
        .select('date', 'status', 'hours_worked', 'note')
        .where({ worker_id: worker.id })
        .orderBy('date', 'desc')
        .limit(60),
      db('worker_advances')
        .select('amount', 'date', 'note')
        .where({ worker_id: worker.id })
        .orderBy('date', 'desc')
        .limit(60),
      db('worker_payments')
        .select('period_start', 'period_end', 'total_hours', 'total_salary', 'advance_paid', 'lunch_cost', 'debt', 'net_payable', 'note')
        .where({ worker_id: worker.id })
        .orderBy('period_start', 'desc')
        .limit(24),
    ]);

    res.json({
      worker,
      attendance,
      advances,
      payments,
      summary: {
        present_days: attendance.filter(a => a.status === 'present').length,
        absent_days: attendance.filter(a => a.status === 'absent').length,
        total_hours: attendance.reduce((s, a) => s + Number(a.hours_worked || 0), 0),
        total_advances: advances.reduce((s, a) => s + Number(a.amount || 0), 0),
        total_paid: payments.reduce((s, p) => s + Number(p.net_payable || 0), 0),
      },
    });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = { getMyPanel };
