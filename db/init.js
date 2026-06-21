const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'procurement.db');

let db = null;

async function getDb() {
  if (!db) {
    const SQL = await initSqlJs();
    if (fs.existsSync(DB_PATH)) {
      const buffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(buffer);
    } else {
      db = new SQL.Database();
    }
  }
  return db;
}

function saveDb() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }
}

async function initDb() {
  const db = await getDb();

  db.run(`
    CREATE TABLE IF NOT EXISTS procurement_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      budget REAL NOT NULL CHECK(budget > 0),
      purpose TEXT NOT NULL,
      expected_date TEXT NOT NULL,
      department TEXT NOT NULL,
      applicant TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','ordered','received')),
      rejection_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS status_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id INTEGER NOT NULL,
      old_status TEXT,
      new_status TEXT NOT NULL,
      operator TEXT NOT NULL,
      remark TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (request_id) REFERENCES procurement_requests(id)
    )
  `);

  db.run(`CREATE INDEX IF NOT EXISTS idx_requests_status ON procurement_requests(status)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_requests_department ON procurement_requests(department)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_logs_request_id ON status_logs(request_id)`);

  saveDb();
  console.log('Database initialized successfully.');
  return db;
}

function queryAll(db, sql, params) {
  const stmt = db.prepare(sql);
  if (params && params.length > 0) stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

function queryGet(db, sql, params) {
  const rows = queryAll(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function queryRun(db, sql, params) {
  db.run(sql, params);
  const result = queryGet(db, 'SELECT last_insert_rowid() AS id', []);
  saveDb();
  return result ? result.id : null;
}

module.exports = { getDb, initDb, saveDb, queryAll, queryGet, queryRun };
