process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://test:test@localhost:5432/testdb';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key';

const db = require('../../db');

function installQueryMock(responder) {
  const queries = [];

  db.client.acquireConnection = async () => ({
    query(queryObj, cb) {
      const text = typeof queryObj === 'string' ? queryObj : queryObj.text;
      const values = typeof queryObj === 'string' ? [] : (queryObj.values || []);
      queries.push({ text, values });

      const respond = () => {
        if (text === 'BEGIN;' || text === 'COMMIT;' || text === 'ROLLBACK;') {
          return { rows: [], rowCount: 0, command: text.replace(';', '') };
        }
        const out = responder ? responder(text, values, queries.length - 1) : {};
        return {
          rows: out?.rows ?? [],
          rowCount: out?.rowCount ?? (out?.rows ? out.rows.length : 0),
          command: out?.command ?? (/^insert/i.test(text) ? 'INSERT' : /^update/i.test(text) ? 'UPDATE' : /^delete/i.test(text) ? 'DELETE' : 'SELECT'),
        };
      };

      try {
        const result = respond();
        if (cb) return cb(null, result);
        return Promise.resolve(result);
      } catch (err) {
        if (cb) return cb(err);
        return Promise.reject(err);
      }
    },
    on() {},
  });

  db.client.releaseConnection = async () => {};
  return queries;
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
  };
  return res;
}

module.exports = { db, installQueryMock, createMockReq: (overrides = {}) => ({ body: {}, params: {}, query: {}, user: { id: 1, role: 'owner' }, ...overrides }), createMockRes };
