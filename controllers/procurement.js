const { validationResult } = require('express-validator');
const { getDb, queryAll, queryGet, queryRun, saveDb } = require('../db/init');

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }
  next();
}

const VALID_STATUSES = ['pending', 'approved', 'rejected', 'ordered', 'received'];

const STATUS_TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['ordered'],
  rejected: [],
  ordered: ['received'],
  received: []
};

async function createRequest(req, res) {
  try {
    const db = await getDb();
    const { item, quantity, budget, purpose, expected_date, department, applicant } = req.body;

    db.run(
      `INSERT INTO procurement_requests (item, quantity, budget, purpose, expected_date, department, applicant)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [item, quantity, budget, purpose, expected_date, department, applicant]
    );

    const newId = queryGet(db, 'SELECT last_insert_rowid() AS id', []).id;

    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [newId, null, 'pending', applicant, '提交采购申请']
    );

    saveDb();

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [newId]);
    res.status(201).json({ message: '采购申请已提交', data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function approveRequest(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (!STATUS_TRANSITIONS[row.status].includes('approved')) {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可审批，仅允许从 pending 审批` });
    }

    db.run("UPDATE procurement_requests SET status = 'approved', updated_at = datetime('now','localtime') WHERE id = ?", [id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, 'approved', operator, '审批通过']
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: '审批通过', data: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function rejectRequest(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator, rejection_reason } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (!STATUS_TRANSITIONS[row.status].includes('rejected')) {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可驳回，仅允许从 pending 驳回` });
    }

    db.run("UPDATE procurement_requests SET status = 'rejected', rejection_reason = ?, updated_at = datetime('now','localtime') WHERE id = ?", [rejection_reason || '', id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, 'rejected', operator, rejection_reason ? `驳回：${rejection_reason}` : '驳回']
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: '已驳回', data: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function markOrdered(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (!STATUS_TRANSITIONS[row.status].includes('ordered')) {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可标记已下单，仅允许从 approved 标记` });
    }

    db.run("UPDATE procurement_requests SET status = 'ordered', updated_at = datetime('now','localtime') WHERE id = ?", [id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, 'ordered', operator, '已下单']
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: '已标记为已下单', data: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function markReceived(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (!STATUS_TRANSITIONS[row.status].includes('received')) {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可到货验收，仅允许从 ordered 验收` });
    }

    db.run("UPDATE procurement_requests SET status = 'received', updated_at = datetime('now','localtime') WHERE id = ?", [id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, 'received', operator, '到货验收']
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: '已标记为到货验收', data: updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listRequests(req, res) {
  try {
    const db = await getDb();
    const { department, status, budget_min, budget_max } = req.query;

    let sql = 'SELECT * FROM procurement_requests WHERE 1=1';
    const params = [];

    if (department) {
      sql += ' AND department = ?';
      params.push(department);
    }
    if (status) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ error: `无效的状态值，允许值：${VALID_STATUSES.join(', ')}` });
      }
      sql += ' AND status = ?';
      params.push(status);
    }
    if (budget_min !== undefined) {
      const min = parseFloat(budget_min);
      if (isNaN(min) || min < 0) return res.status(400).json({ error: 'budget_min 必须为非负数字' });
      sql += ' AND budget >= ?';
      params.push(min);
    }
    if (budget_max !== undefined) {
      const max = parseFloat(budget_max);
      if (isNaN(max) || max < 0) return res.status(400).json({ error: 'budget_max 必须为非负数字' });
      sql += ' AND budget <= ?';
      params.push(max);
    }

    sql += ' ORDER BY created_at DESC';
    const rows = queryAll(db, sql, params);
    res.json({ data: rows, total: rows.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getRequest(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    res.json({ data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getPendingStats(req, res) {
  try {
    const db = await getDb();
    const row = queryGet(db, `
      SELECT
        COUNT(*) AS count,
        COALESCE(SUM(budget), 0) AS total_budget
      FROM procurement_requests
      WHERE status = 'pending'
    `, []);

    const byDept = queryAll(db, `
      SELECT department, COUNT(*) AS count, COALESCE(SUM(budget), 0) AS total_budget
      FROM procurement_requests
      WHERE status = 'pending'
      GROUP BY department
      ORDER BY total_budget DESC
    `, []);

    res.json({
      data: {
        total_pending: row.count,
        total_pending_budget: row.total_budget,
        by_department: byDept
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getStatusLogs(req, res) {
  try {
    const db = await getDb();
    const requestId = parseInt(req.params.id, 10);

    const request = queryGet(db, 'SELECT id FROM procurement_requests WHERE id = ?', [requestId]);
    if (!request) return res.status(404).json({ error: '采购申请不存在' });

    const logs = queryAll(db, 'SELECT * FROM status_logs WHERE request_id = ? ORDER BY created_at ASC', [requestId]);
    res.json({ data: logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  validate,
  VALID_STATUSES,
  createRequest,
  approveRequest,
  rejectRequest,
  markOrdered,
  markReceived,
  listRequests,
  getRequest,
  getPendingStats,
  getStatusLogs
};
