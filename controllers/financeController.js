const db = require('../db');

const applyDateTypeFilter = (qb, { from, to, type }, prefix = '') => {
  const col = (name) => (prefix ? `${prefix}.${name}` : name);
  if (from) qb.where(col('date'), '>=', from);
  if (to) qb.where(col('date'), '<=', to);
  if (type) qb.where(col('type'), type);
};

const listExpenses = (table, query) =>
  db(table)
    .modify(applyDateTypeFilter, query)
    .orderBy('date', 'desc');

const createExpense = async (table, { type, amount, date, description }) => {
  const [row] = await db(table)
    .insert({
      type: type ?? null,
      amount: amount ?? null,
      date: date ?? null,
      description: description ?? null,
    })
    .returning('id');
  return row.id;
};

const sumByDateRange = (table, from, to) =>
  db(table)
    .whereBetween('date', [from, to])
    .select(db.raw('COALESCE(SUM(amount), 0) AS total'))
    .first();

const sumByTypeAndDateRange = (table, from, to) =>
  db(table)
    .whereBetween('date', [from, to])
    .select('type', db.raw('COALESCE(SUM(amount), 0) AS total'))
    .groupBy('type');

// ---- درآمدها ----

const getIncomes = async (req, res) => {
  try {
    const rows = await db('income_records as ir')
      .leftJoin('customers as c', 'ir.customer_id', 'c.id')
      .leftJoin('invoices as i', 'ir.invoice_id', 'i.id')
      .select('ir.*', 'c.name as customer_name', 'i.bill_number')
      .modify(applyDateTypeFilter, req.query, 'ir')
      .orderBy('ir.date', 'desc');
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const addIncome = async (req, res) => {
  try {
    const { type, invoice_id, customer_id, amount, date, description } = req.body;
    const [row] = await db('income_records')
      .insert({
        type: type ?? null,
        invoice_id: invoice_id || null,
        customer_id: customer_id || null,
        amount: amount ?? null,
        date: date ?? null,
        description: description ?? null,
      })
      .returning('id');
    res.status(201).json({ id: row.id, message: 'درآمد ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const deleteIncome = async (req, res) => {
  try {
    await db('income_records').where({ id: req.params.id }).del();
    res.json({ message: 'درآمد حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ---- مصارف کارخانه ----

const getFactoryExpenses = async (req, res) => {
  try {
    res.json(await listExpenses('factory_expenses', req.query));
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const addFactoryExpense = async (req, res) => {
  try {
    const id = await createExpense('factory_expenses', req.body);
    res.status(201).json({ id, message: 'مصرف کارخانه ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const deleteFactoryExpense = async (req, res) => {
  try {
    await db('factory_expenses').where({ id: req.params.id }).del();
    res.json({ message: 'مصرف حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ---- مصارف خانه ----

const getHomeExpenses = async (req, res) => {
  try {
    res.json(await listExpenses('home_expenses', req.query));
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const addHomeExpense = async (req, res) => {
  try {
    const id = await createExpense('home_expenses', req.body);
    res.status(201).json({ id, message: 'مصرف خانه ثبت شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

const deleteHomeExpense = async (req, res) => {
  try {
    await db('home_expenses').where({ id: req.params.id }).del();
    res.json({ message: 'مصرف حذف شد.' });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

// ---- داشبورد مالی کلی ----

const getDashboard = async (req, res) => {
  try {
    const { month, year } = req.query;
    // فرانت‌اند حالا بازهٔ دقیق ماه شمسی را می‌فرستد؛ اگر نفرستاد، همان روش قبلی (ماه میلادی)
    const from = req.query.from || `${year}-${month}-01`;
    const to = req.query.to || `${year}-${month}-31`;

    const [income, factExp, homeExp, incomeByType, factByType, homeByType] = await Promise.all([
      sumByDateRange('income_records', from, to),
      sumByDateRange('factory_expenses', from, to),
      sumByDateRange('home_expenses', from, to),
      sumByTypeAndDateRange('income_records', from, to),
      sumByTypeAndDateRange('factory_expenses', from, to),
      sumByTypeAndDateRange('home_expenses', from, to),
    ]);

    const totalIncome = Number(income.total || 0);
    const totalFactoryExpenses = Number(factExp.total || 0);
    const totalHomeExpenses = Number(homeExp.total || 0);
    const totalExpense = totalFactoryExpenses + totalHomeExpenses;

    res.json({
      month,
      year,
      total_income: totalIncome,
      total_factory_expenses: totalFactoryExpenses,
      total_home_expenses: totalHomeExpenses,
      total_expenses: totalExpense,
      net_profit: totalIncome - totalExpense,
      income_by_type: incomeByType,
      factory_by_type: factByType,
      home_by_type: homeByType,
    });
  } catch (err) { console.error(err); res.status(500).json({ message: 'خطای سرور.' }); }
};

module.exports = {
  getIncomes, addIncome, deleteIncome,
  getFactoryExpenses, addFactoryExpense, deleteFactoryExpense,
  getHomeExpenses, addHomeExpense, deleteHomeExpense,
  getDashboard,
};
