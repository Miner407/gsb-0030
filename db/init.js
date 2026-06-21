const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'procurement.db');

let db = null;

const BUDGET_THRESHOLD = 50000;

const LOGISTICS_STATUSES = ['pending_shipment', 'in_transit', 'partial_arrival', 'arrived', 'abnormal'];

const VALID_STATUSES = [
  'pending_l1',
  'pending_l2',
  'approved_l1',
  'approved',
  'rejected',
  'ordered',
  'partial_received',
  'received',
  'cancelled'
];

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
    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      contact_person TEXT NOT NULL,
      phone TEXT NOT NULL,
      main_category TEXT NOT NULL,
      rating INTEGER NOT NULL DEFAULT 3 CHECK(rating BETWEEN 1 AND 5),
      enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    )
  `);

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
      status TEXT NOT NULL DEFAULT 'pending_l1' CHECK(status IN (
        'pending_l1','pending_l2','approved_l1','approved','rejected',
        'ordered','partial_received','received','cancelled'
      )),
      rejection_reason TEXT,
      received_quantity INTEGER NOT NULL DEFAULT 0 CHECK(received_quantity >= 0),
      unit_price REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS purchase_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT NOT NULL UNIQUE,
      request_id INTEGER NOT NULL,
      supplier_id INTEGER NOT NULL,
      order_date TEXT NOT NULL,
      expected_arrival_date TEXT NOT NULL,
      logistics_status TEXT NOT NULL DEFAULT 'pending_shipment' CHECK(logistics_status IN (
        'pending_shipment','in_transit','partial_arrival','arrived','abnormal'
      )),
      actual_quantity INTEGER NOT NULL DEFAULT 0 CHECK(actual_quantity >= 0),
      inspector TEXT,
      inspection_remark TEXT,
      inspection_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      FOREIGN KEY (request_id) REFERENCES procurement_requests(id),
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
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
  db.run(`CREATE INDEX IF NOT EXISTS idx_requests_expected_date ON procurement_requests(expected_date)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_logs_request_id ON status_logs(request_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_suppliers_enabled ON suppliers(enabled)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_orders_request_id ON purchase_orders(request_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_orders_supplier_id ON purchase_orders(supplier_id)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_orders_logistics ON purchase_orders(logistics_status)`);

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

function generatePoNumber() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PO${y}${m}${d}${rand}`;
}

module.exports = {
  getDb,
  initDb,
  saveDb,
  queryAll,
  queryGet,
  queryRun,
  generatePoNumber,
  BUDGET_THRESHOLD,
  LOGISTICS_STATUSES,
  VALID_STATUSES
};
