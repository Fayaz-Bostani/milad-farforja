const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { types } = require('pg');
const { db, installQueryMock } = require('./helpers/mockDb');
const { nextNumber } = require('../utils/numbering');
const toBoolean = require('../utils/boolean');

describe('db and utilities', () => {
  after(async () => {
    await db.destroy();
  });

  it('configures Knex with PostgreSQL client and INT8 number parser', () => {
    assert.equal(db.client.config.client, 'pg');
    const int8Parser = types.getTypeParser(types.builtins.INT8);
    assert.equal(int8Parser('42'), 42);
    assert.equal(typeof int8Parser('42'), 'number');
  });

  it('throws when no database connection settings exist', () => {
    const prevUrl = process.env.DATABASE_URL;
    const prevHost = process.env.DB_HOST;
    const prevUser = process.env.DB_USER;
    const prevName = process.env.DB_NAME;
    delete process.env.DATABASE_URL;
    delete process.env.DB_HOST;
    delete process.env.DB_USER;
    delete process.env.DB_NAME;

    const dbPath = require.resolve('../db');
    const cached = require.cache[dbPath];
    delete require.cache[dbPath];

    try {
      assert.throws(() => require('../db'), /DATABASE_URL/);
    } finally {
      require.cache[dbPath] = cached;
      process.env.DATABASE_URL = prevUrl;
      if (prevHost !== undefined) process.env.DB_HOST = prevHost;
      if (prevUser !== undefined) process.env.DB_USER = prevUser;
      if (prevName !== undefined) process.env.DB_NAME = prevName;
    }
  });

  it('nextNumber compiles whitelisted identifier queries and rejects invalid tables', async () => {
    const queries = installQueryMock(() => ({ rows: [{ n: 108 }] }));

    const nextOrder = await nextNumber('orders');
    assert.equal(nextOrder, '108');
    assert.match(queries[0].text, /from "orders"/);
    assert.match(queries[0].text, /"order_number"::numeric/);

    const nextBill = await nextNumber('invoices');
    assert.equal(nextBill, '108');
    assert.match(queries[1].text, /from "invoices"/);
    assert.match(queries[1].text, /"bill_number"::numeric/);

    await assert.rejects(() => nextNumber('orders; DROP TABLE users;--'), /جدول نامعتبر/);
  });

  it('toBoolean parses string, numeric, and boolean inputs consistently', () => {
    assert.equal(toBoolean(true), true);
    assert.equal(toBoolean(1), true);
    assert.equal(toBoolean('true'), true);
    assert.equal(toBoolean('YES'), true);
    assert.equal(toBoolean('1'), true);
    assert.equal(toBoolean('false'), false);
    assert.equal(toBoolean(0), false);
    assert.equal(toBoolean(null), false);
  });
});
