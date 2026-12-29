const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { db, installQueryMock, createMockReq, createMockRes } = require('./helpers/mockDb');

const authController = require('../controllers/authController');
const customersController = require('../controllers/customersController');
const financeController = require('../controllers/financeController');
const inventoryController = require('../controllers/inventoryController');
const invoicesController = require('../controllers/invoicesController');
const myAccountController = require('../controllers/myAccountController');
const myWorkerController = require('../controllers/myWorkerController');
const notesController = require('../controllers/notesController');
const notificationsController = require('../controllers/notificationsController');
const ordersController = require('../controllers/ordersController');
const productsController = require('../controllers/productsController');
const siteController = require('../controllers/siteController');
const usersController = require('../controllers/usersController');
const viewController = require('../controllers/viewController');
const workerLedgerController = require('../controllers/workerLedgerController');
const workersController = require('../controllers/workersController');

describe('controllers with Knex query builder', () => {
  after(async () => {
    await db.destroy();
  });

  describe('SQL injection protection & parameterization', () => {
    it('parameterizes malicious strings in authController.login', async () => {
      const queries = installQueryMock(() => ({ rows: [] }));
      const payload = "admin@example.com' OR '1'='1";
      const req = createMockReq({ body: { email: payload, password: 'secret' } });
      const res = createMockRes();

      await authController.login(req, res);

      assert.equal(res.statusCode, 401);
      assert.equal(queries.length, 1);
      assert.equal(queries[0].text.includes(payload), false);
      assert.deepEqual(queries[0].values, [payload, true, 1]);
    });

    it('parameterizes dynamic filters in financeController.getIncomes', async () => {
      const queries = installQueryMock(() => ({ rows: [] }));
      const maliciousType = "sale' UNION SELECT * FROM users--";
      const req = createMockReq({ query: { from: '2026-01-01', to: '2026-01-31', type: maliciousType } });
      const res = createMockRes();

      await financeController.getIncomes(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(queries[0].text.includes(maliciousType), false);
      assert.deepEqual(queries[0].values, ['2026-01-01', '2026-01-31', maliciousType]);
    });

    it('parameterizes dynamic status filter in ordersController.getAll', async () => {
      const queries = installQueryMock(() => ({ rows: [] }));
      const req = createMockReq({ query: { status: "pending'; DELETE FROM orders;--" } });
      const res = createMockRes();

      await ordersController.getAll(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(queries[0].text.includes('DELETE FROM orders'), false);
      assert.deepEqual(queries[0].values, ["pending'; DELETE FROM orders;--"]);
    });
  });

  describe('authController', () => {
    it('logs in an approved active user and returns JWT + user profile', async () => {
      const passwordHash = await bcrypt.hash('pass1234', 4);
      installQueryMock(() => ({
        rows: [{
          id: 7,
          name: 'Ali',
          email: 'ali@example.com',
          password_hash: passwordHash,
          role: 'admin',
          is_approved: true,
          is_active: true,
        }],
      }));
      const req = createMockReq({ body: { email: 'ali@example.com', password: 'pass1234' } });
      const res = createMockRes();

      await authController.login(req, res);

      assert.equal(res.statusCode, 200);
      assert.ok(res.body.token);
      assert.deepEqual(res.body.user, { id: 7, name: 'Ali', email: 'ali@example.com', role: 'admin' });
    });

    it('registers customer by default when invalid role is supplied', async () => {
      const queries = installQueryMock((text) => {
        if (/^select/i.test(text)) return { rows: [] };
        return { rows: [], rowCount: 1 };
      });
      const req = createMockReq({
        body: { name: 'Reza', email: 'reza@example.com', password: 'secret', role: 'owner' },
      });
      const res = createMockRes();

      await authController.register(req, res);

      assert.equal(res.statusCode, 201);
      assert.match(queries[1].text, /\("email", "is_approved", "name", "password_hash", "role"\)/);
      assert.equal(queries[1].values[1], false);
      assert.equal(queries[1].values[4], 'customer');
    });
  });

  describe('customersController', () => {
    it('computes financial summary in getOne', async () => {
      installQueryMock((text) => {
        if (/from "customers"/i.test(text)) return { rows: [{ id: 5, name: 'Sara' }] };
        if (/from "orders"/i.test(text)) return { rows: [{ id: 1, order_number: '10' }] };
        if (/SUM\(total_amount\)/i.test(text)) return { rows: [{ total_purchases: '1500.00' }] };
        if (/from "invoices"/i.test(text)) return { rows: [{ id: 2, bill_number: '20', total_amount: '1500.00' }] };
        if (/SUM\(amount\)/i.test(text)) return { rows: [{ total_paid: '600.00' }] };
        if (/from "customer_payments"/i.test(text)) return { rows: [{ id: 3, amount: '600.00' }] };
        return { rows: [] };
      });
      const req = createMockReq({ params: { id: '5' } });
      const res = createMockRes();

      await customersController.getOne(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.financial.balance, 900);
    });

    it('normalizes undefined optional fields to null on create and returns insert id', async () => {
      const queries = installQueryMock(() => ({ rows: [{ id: 12 }], rowCount: 1 }));
      const req = createMockReq({ body: { customer_code: 'C-12', name: 'Test' } });
      const res = createMockRes();

      await customersController.create(req, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.id, 12);
      assert.match(queries[0].text, /returning "id"/i);
      assert.deepEqual(queries[0].values, [null, 'C-12', 'Test', null, null]);
    });

    it('maps PostgreSQL 23505 error in update to 400', async () => {
      installQueryMock(() => {
        const err = new Error('duplicate key');
        err.code = '23505';
        throw err;
      });
      const req = createMockReq({ params: { id: '5' }, body: { customer_code: 'C-1', name: 'Test' } });
      const res = createMockRes();

      await customersController.update(req, res);

      assert.equal(res.statusCode, 400);
    });

    it('deletes customer and related records inside a transaction and rolls back on failure', async () => {
      const queries = installQueryMock((text) => {
        if (/delete from "customers"/i.test(text)) return { rowCount: 1 };
        return { rowCount: 2 };
      });
      const res = createMockRes();
      await customersController.remove(createMockReq({ params: { id: '9' } }), res);

      assert.equal(res.statusCode, 200);
      assert.equal(queries[0].text, 'BEGIN;');
      assert.equal(queries[queries.length - 1].text, 'COMMIT;');

      const failQueries = installQueryMock((text) => {
        if (/delete from "invoices"/i.test(text)) throw new Error('boom');
        return { rowCount: 1 };
      });
      const failRes = createMockRes();
      await customersController.remove(createMockReq({ params: { id: '9' } }), failRes);

      assert.equal(failRes.statusCode, 500);
      assert.equal(failQueries[failQueries.length - 1].text, 'ROLLBACK');
    });
  });

  describe('financeController', () => {
    it('calculates dashboard totals and net profit', async () => {
      installQueryMock((text) => {
        if (/GROUP BY/i.test(text)) return { rows: [{ type: 'general', total: '100' }] };
        if (/from "income_records"/i.test(text)) return { rows: [{ total: '5000' }] };
        if (/from "factory_expenses"/i.test(text)) return { rows: [{ total: '1200' }] };
        if (/from "home_expenses"/i.test(text)) return { rows: [{ total: '800' }] };
        return { rows: [] };
      });
      const req = createMockReq({ query: { month: '05', year: '2026' } });
      const res = createMockRes();

      await financeController.getDashboard(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.total_income, 5000);
      assert.equal(res.body.total_expenses, 2000);
      assert.equal(res.body.net_profit, 3000);
    });
  });

  describe('inventoryController', () => {
    it('updates raw material stock and logs change in a transaction', async () => {
      const queries = installQueryMock((text) => {
        if (/select "stock" from "raw_materials"/i.test(text)) return { rows: [{ stock: '10.50' }] };
        return { rowCount: 1 };
      });
      const req = createMockReq({
        body: { material_id: 3, change_amount: 4.5, reason: 'purchase', date: '2026-05-01' },
      });
      const res = createMockRes();

      await inventoryController.logRawMaterial(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.new_stock, 15);
      assert.equal(queries[0].text, 'BEGIN;');
      assert.equal(queries[queries.length - 1].text, 'COMMIT;');
    });

    it('uses PostgreSQL ON CONFLICT merge for product inventory upsert', async () => {
      const queries = installQueryMock(() => ({ rowCount: 1 }));
      const req = createMockReq({ body: { product_id: 4, quantity: 25, total_weight: 100 } });
      const res = createMockRes();

      await inventoryController.updateProductInventory(req, res);

      assert.equal(res.statusCode, 200);
      assert.match(queries[0].text, /on conflict \("product_id"\) do update/i);
    });

    it('compares stock column against min_stock column in getLowStock', async () => {
      const queries = installQueryMock(() => ({ rows: [] }));
      const res = createMockRes();

      await inventoryController.getLowStock(createMockReq(), res);

      assert.equal(res.statusCode, 200);
      assert.match(queries[0].text, /"stock" <= "min_stock"/i);
    });
  });

  describe('invoicesController', () => {
    it('rejects create before opening transaction when no customer or name is given', async () => {
      const queries = installQueryMock();
      const req = createMockReq({ body: { items: [] } });
      const res = createMockRes();

      await invoicesController.create(req, res);

      assert.equal(res.statusCode, 400);
      assert.equal(queries.length, 0);
    });

    it('creates invoice with auto bill number, settings, QR code, and batch items', async () => {
      const queries = installQueryMock((text) => {
        if (/FILTER \(WHERE "bill_number"/i.test(text)) return { rows: [{ n: 55 }] };
        if (/from "settings"/i.test(text)) return { rows: [{ setting_key: 'factory_name', setting_value: 'Milad' }] };
        if (/insert into "invoices"/i.test(text)) return { rows: [{ id: 88 }], rowCount: 1 };
        return { rowCount: 2 };
      });
      const req = createMockReq({
        body: {
          customer_name_text: 'Walk-in',
          date: '2026-05-10',
          items: [
            { item_name: 'Gate', weight: 10, quantity: 2, unit_price: 500, total_price: 1000 },
            { item_name: 'Fence', weight: 5, quantity: 1, unit_price: 300, total_price: 300 },
          ],
        },
      });
      const res = createMockRes();

      await invoicesController.create(req, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.id, 88);
      assert.equal(res.body.bill_number, '55');
      assert.equal(queries[0].text, 'BEGIN;');
      assert.equal(queries[queries.length - 1].text, 'COMMIT;');
      const itemsInsert = queries.find(q => /insert into "invoice_items"/i.test(q.text));
      assert.ok(itemsInsert);
    });

    it('returns 404 on update when invoice does not exist', async () => {
      installQueryMock((text) => {
        if (/update "invoices"/i.test(text)) return { rowCount: 0 };
        return { rows: [] };
      });
      const req = createMockReq({
        params: { id: '999' },
        body: { bill_number: '12', customer_name_text: 'Walk-in', date: '2026-05-10', items: [] },
      });
      const res = createMockRes();

      await invoicesController.update(req, res);

      assert.equal(res.statusCode, 404);
    });
  });

  describe('usersController', () => {
    it('prevents non-owner from assigning admin role', async () => {
      installQueryMock(() => ({ rows: [{ id: 2, role: 'staff' }] }));
      const req = createMockReq({
        user: { id: 1, role: 'admin' },
        params: { id: '2' },
        body: { role: 'admin' },
      });
      const res = createMockRes();

      await usersController.updateUser(req, res);

      assert.equal(res.statusCode, 403);
    });

    it('uses FOR UPDATE locking inside transaction in linkWorker', async () => {
      const queries = installQueryMock((text) => {
        if (/from "users"/i.test(text)) return { rows: [{ role: 'staff' }] };
        if (/from "workers".*for update/i.test(text)) return { rows: [{ user_id: null }] };
        return { rowCount: 1 };
      });
      const req = createMockReq({ params: { id: '15' }, body: { worker_id: 3 } });
      const res = createMockRes();

      await usersController.linkWorker(req, res);

      assert.equal(res.statusCode, 200);
      assert.ok(queries.some(q => /for update/i.test(q.text)));
      assert.ok(queries.some(q => q.text === 'COMMIT;'));
    });

    it('auto-creates customer record when approving customer user', async () => {
      const queries = installQueryMock((text) => {
        if (/select "id", "role" from "users"/i.test(text)) return { rows: [{ id: 20, role: 'customer' }] };
        if (/from "customers" where "user_id"/i.test(text)) return { rows: [] };
        if (/select "name" from "users"/i.test(text)) return { rows: [{ name: 'Nima' }] };
        if (/from "customers" where "customer_code"/i.test(text)) return { rows: [] };
        return { rowCount: 1 };
      });
      const req = createMockReq({ params: { id: '20' }, body: { is_approved: true } });
      const res = createMockRes();

      await usersController.approveUser(req, res);

      assert.equal(res.statusCode, 200);
      assert.ok(queries.some(q => /insert into "customers"/i.test(q.text)));
    });
  });

  describe('notesController', () => {
    it('creates note and syncs valid recipients inside a transaction', async () => {
      const queries = installQueryMock((text) => {
        if (/insert into "notes"/i.test(text)) return { rows: [{ id: 33 }], rowCount: 1 };
        if (/from "users" where "id" in/i.test(text)) return { rows: [{ id: 2 }, { id: 3 }] };
        if (/from "note_shares"/i.test(text)) return { rows: [] };
        return { rowCount: 1 };
      });
      const req = createMockReq({
        user: { id: 1, role: 'owner' },
        body: { title: 'Shift Note', body: 'Check gate', share_with: [1, 2, 3, 'bad'] },
      });
      const res = createMockRes();

      await notesController.create(req, res);

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.id, 33);
      assert.equal(queries[0].text, 'BEGIN;');
      assert.equal(queries[queries.length - 1].text, 'COMMIT;');
      const recipientQuery = queries.find(q => /from "users" where "id" in/i.test(q.text));
      assert.deepEqual(recipientQuery.values, [2, 3, 'admin', 'owner', 'staff', true, true]);
    });

    it('marks shared note as read when opened by recipient', async () => {
      const queries = installQueryMock((text) => {
        if (/from "notes" where "id"/i.test(text)) return { rows: [{ id: 10, user_id: 99, title: 'T', body: 'B' }] };
        if (/from "note_shares" where "note_id"/i.test(text)) return { rows: [{ id: 1 }] };
        if (/from "note_files"/i.test(text)) return { rows: [] };
        if (/select "name" from "users"/i.test(text)) return { rows: [{ name: 'Owner' }] };
        return { rowCount: 1 };
      });
      const req = createMockReq({ user: { id: 5, role: 'staff' }, params: { id: '10' } });
      const res = createMockRes();

      await notesController.getOne(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(res.body.note.mine, false);
      assert.ok(queries.some(q => /update "note_shares" set "is_read" = \$1/i.test(q.text)));
    });
  });

  describe('workerLedgerController & workersController', () => {
    it('calculates daily wage server-side and saves contract jobs transactionally', async () => {
      const queries = installQueryMock((text) => {
        if (/from "workers"/i.test(text)) {
          return { rows: [{ id: 4, worker_code: 'W4', full_name: 'Hasan', work_type: 'daily', daily_rate: 800, hourly_rate: 100, day_hours: 8 }] };
        }
        if (/from "worker_attendance"/i.test(text)) return { rows: [] };
        return { rowCount: 1 };
      });
      const req = createMockReq({
        body: {
          worker_id: 4,
          date: '2026-05-01',
          day_part: 'half',
          jobs: [{ job_type: 'weld', quantity: 10, unit_price: 50 }],
        },
      });
      const res = createMockRes();

      await workerLedgerController.saveDay(req, res);

      assert.equal(res.statusCode, 200);
      const attInsert = queries.find(q => /insert into "worker_attendance"/i.test(q.text));
      assert.ok(attInsert);
      assert.ok(attInsert.values.includes(400)); // half of 800
      const jobInsert = queries.find(q => /insert into "worker_contract_jobs"/i.test(q.text));
      assert.ok(jobInsert);
      assert.ok(jobInsert.values.includes(500)); // 10 * 50
    });

    it('upserts attendance with composite conflict key in workersController.logAttendance', async () => {
      const queries = installQueryMock(() => ({ rowCount: 1 }));
      const req = createMockReq({
        body: { worker_id: 4, date: '2026-05-02', status: 'present', hours_worked: 8, note: 'ok' },
      });
      const res = createMockRes();

      await workersController.logAttendance(req, res);

      assert.equal(res.statusCode, 200);
      assert.match(queries[0].text, /on conflict \("worker_id", "date"\) do update/i);
    });
  });

  describe('remaining read/write controllers', () => {
    it('upserts multiple settings keys in siteController.getPublicSettings', async () => {
      installQueryMock(() => ({
        rows: [
          { setting_key: 'logo_path', setting_value: '/uploads/site/logo.png' },
          { setting_key: 'logo_updated_at', setting_value: '12345' },
        ],
      }));
      const res = createMockRes();
      await siteController.getPublicSettings(createMockReq(), res);
      assert.deepEqual(res.body, { logo_path: '/uploads/site/logo.png', logo_updated_at: '12345' });
    });

    it('handles productsController, notificationsController, viewController, myWorkerController, myAccountController', async () => {
      installQueryMock((text) => {
        if (/insert into "products"/i.test(text)) return { rows: [{ id: 11 }], rowCount: 1 };
        if (/from "customers"/i.test(text)) return { rows: [{ id: 2, name: 'Cust' }] };
        if (/from "workers"/i.test(text)) return { rows: [{ id: 3, full_name: 'Worker' }] };
        if (/count\(\*\)/i.test(text)) return { rows: [{ unread: 2 }] };
        return { rows: [], rowCount: 1 };
      });

      const prodRes = createMockRes();
      await productsController.create(createMockReq({ body: { product_code: 'P1', name: 'Rail', is_custom: 'true' } }), prodRes);
      assert.equal(prodRes.statusCode, 201);

      const notifRes = createMockRes();
      await notificationsController.getAll(createMockReq(), notifRes);
      assert.equal(notifRes.body.unread, 2);

      const viewRes = createMockRes();
      await viewController.getWorkerProducts(createMockReq(), viewRes);
      assert.equal(viewRes.statusCode, 200);

      const myWorkerRes = createMockRes();
      await myWorkerController.getMyPanel(createMockReq({ user: { id: 3, role: 'staff' } }), myWorkerRes);
      assert.equal(myWorkerRes.statusCode, 200);

      const myAccountRes = createMockRes();
      await myAccountController.getMyAccount(createMockReq({ user: { id: 2, role: 'customer' } }), myAccountRes);
      assert.equal(myAccountRes.statusCode, 200);
    });
  });
});
