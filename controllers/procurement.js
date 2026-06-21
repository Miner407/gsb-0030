const { validationResult } = require('express-validator');
const { getDb, queryAll, queryGet, queryRun, saveDb, generatePoNumber, BUDGET_THRESHOLD, VALID_STATUSES, LOGISTICS_STATUSES } = require('../db/init');

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }
  next();
}

const REASONABLE_UNIT_PRICE_MIN = 0.01;
const REASONABLE_QUANTITY_MAX = 100000;

const STATUS_TRANSITIONS = {
  pending_l1: ['approved_l1', 'rejected'],
  approved_l1: ['pending_l2', 'approved'],
  pending_l2: ['approved', 'rejected'],
  approved: ['ordered'],
  rejected: [],
  ordered: ['partial_received', 'received'],
  partial_received: ['received'],
  received: [],
  cancelled: []
};

function buildRequestWithDetail(db, row) {
  if (!row) return null;
  const po = queryGet(db, `SELECT po.*, s.name AS supplier_name
    FROM purchase_orders po LEFT JOIN suppliers s ON po.supplier_id = s.id
    WHERE po.request_id = ?`, [row.id]);
  return { ...row, purchase_order: po, budget_threshold: BUDGET_THRESHOLD };
}

async function createRequest(req, res) {
  try {
    const db = await getDb();
    const { item, quantity, budget, purpose, expected_date, department, applicant } = req.body;

    if (quantity > REASONABLE_QUANTITY_MAX) {
      return res.status(400).json({ error: `数量过大：${quantity}，最大允许 ${REASONABLE_QUANTITY_MAX}，请确认或分批提交` });
    }

    const unitPrice = budget / quantity;
    if (unitPrice < REASONABLE_UNIT_PRICE_MIN) {
      return res.status(400).json({
        error: `预算与数量不匹配：单价仅 ${unitPrice.toFixed(4)}，低于最低合理单价 ${REASONABLE_UNIT_PRICE_MIN}`
      });
    }

    const expected = new Date(expected_date);
    const now = new Date();
    if (expected < now) {
      return res.status(400).json({ error: '期望到货日期不能早于当前日期' });
    }

    const initialStatus = 'pending_l1';

    db.run(
      `INSERT INTO procurement_requests (item, quantity, budget, purpose, expected_date, department, applicant, status, unit_price)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [item, quantity, budget, purpose, expected_date, department, applicant, initialStatus, unitPrice]
    );

    const newId = queryGet(db, 'SELECT last_insert_rowid() AS id', []).id;

    const remark = budget > BUDGET_THRESHOLD
      ? `提交采购申请（预算 ${budget} 超过阈值 ${BUDGET_THRESHOLD}，需二级审批）`
      : `提交采购申请（预算 ${budget} 未超过阈值 ${BUDGET_THRESHOLD}，一级审批即可）`;

    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [newId, null, initialStatus, applicant, remark]
    );

    saveDb();

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [newId]);
    res.status(201).json({ message: '采购申请已提交', data: buildRequestWithDetail(db, row) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function approveL1(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (row.status !== 'pending_l1') {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可进行一级审批，仅允许从 pending_l1 审批` });
    }

    let newStatus;
    let remark;
    if (row.budget > BUDGET_THRESHOLD) {
      newStatus = 'pending_l2';
      remark = `一级审批通过（预算 ${row.budget} 超过阈值 ${BUDGET_THRESHOLD}，进入二级审批）`;
    } else {
      newStatus = 'approved';
      remark = `一级审批通过（预算 ${row.budget} 未超过阈值 ${BUDGET_THRESHOLD}，已完成全部审批）`;
    }

    db.run("UPDATE procurement_requests SET status = ?, updated_at = datetime('now','localtime') WHERE id = ?", [newStatus, id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, newStatus, operator, remark]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: remark, data: buildRequestWithDetail(db, updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function approveL2(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });
    if (row.status !== 'pending_l2') {
      return res.status(400).json({ error: `当前状态 ${row.status} 不可进行二级审批，仅允许从 pending_l2 审批` });
    }

    const newStatus = 'approved';
    const remark = '二级审批通过，已完成全部审批流程';

    db.run("UPDATE procurement_requests SET status = ?, updated_at = datetime('now','localtime') WHERE id = ?", [newStatus, id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, newStatus, operator, remark]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: remark, data: buildRequestWithDetail(db, updated) });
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

    if (row.status !== 'pending_l1' && row.status !== 'pending_l2') {
      return res.status(400).json({
        error: `当前状态 ${row.status} 不可驳回，仅允许从 pending_l1 或 pending_l2 驳回`
      });
    }

    if (!rejection_reason || !rejection_reason.trim()) {
      return res.status(400).json({ error: '驳回时必须填写驳回原因（rejection_reason）' });
    }

    const newStatus = 'rejected';
    db.run(
      "UPDATE procurement_requests SET status = ?, rejection_reason = ?, updated_at = datetime('now','localtime') WHERE id = ?",
      [newStatus, rejection_reason.trim(), id]
    );
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, newStatus, operator, `驳回原因：${rejection_reason.trim()}`]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: '已驳回', data: buildRequestWithDetail(db, updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function markOrdered(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { operator, supplier_id, expected_arrival_date } = req.body;

    const row = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '采购申请不存在' });

    if (row.status !== 'approved') {
      return res.status(400).json({
        error: `当前状态 ${row.status} 不可标记已下单，仅允许从 approved 标记。请确保已完成一级/二级审批`
      });
    }

    if (!supplier_id) {
      return res.status(400).json({ error: '标记已下单时必须选择供应商（supplier_id）' });
    }

    if (!expected_arrival_date) {
      return res.status(400).json({ error: '标记已下单时必须指定预计到货日期（expected_arrival_date）' });
    }

    const existingPo = queryGet(db, 'SELECT id FROM purchase_orders WHERE request_id = ?', [id]);
    if (existingPo) return res.status(400).json({ error: '该采购申请已生成采购单，请勿重复操作' });

    const supplier = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [supplier_id]);
    if (!supplier) return res.status(404).json({ error: '供应商不存在' });
    if (!supplier.enabled) return res.status(400).json({ error: '该供应商已被禁用，请选择其他供应商' });

    let poNumber;
    let attempts = 0;
    do {
      poNumber = generatePoNumber();
      attempts++;
      const dup = queryGet(db, 'SELECT id FROM purchase_orders WHERE po_number = ?', [poNumber]);
      if (!dup) break;
    } while (attempts < 5);

    const orderDate = new Date().toISOString().split('T')[0];

    db.run(
      `INSERT INTO purchase_orders (po_number, request_id, supplier_id, order_date, expected_arrival_date)
       VALUES (?, ?, ?, ?, ?)`,
      [poNumber, id, supplier_id, orderDate, expected_arrival_date]
    );

    db.run("UPDATE procurement_requests SET status = 'ordered', updated_at = datetime('now','localtime') WHERE id = ?", [id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [id, row.status, 'ordered', operator || 'system',
        `生成采购单：${poNumber}，下单日期：${orderDate}，预计到货：${expected_arrival_date}，供应商：${supplier.name}`]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [id]);
    res.json({ message: `已生成采购单 ${poNumber}`, data: buildRequestWithDetail(db, updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listRequests(req, res) {
  try {
    const db = await getDb();
    const {
      department, status, budget_min, budget_max,
      expected_date_from, expected_date_to,
      supplier_id, supplier_name, logistics_status
    } = req.query;

    let sql = `SELECT DISTINCT pr.*, po.logistics_status AS po_logistics_status,
                      po.id AS po_id, po.po_number, po.supplier_id, s.name AS supplier_name
               FROM procurement_requests pr
               LEFT JOIN purchase_orders po ON pr.id = po.request_id
               LEFT JOIN suppliers s ON po.supplier_id = s.id
               WHERE 1=1`;
    const params = [];

    if (department) {
      sql += ' AND pr.department = ?';
      params.push(department);
    }
    if (status) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ error: `无效的状态值，允许值：${VALID_STATUSES.join(', ')}` });
      }
      sql += ' AND pr.status = ?';
      params.push(status);
    }
    if (budget_min !== undefined) {
      const min = parseFloat(budget_min);
      if (isNaN(min) || min < 0) return res.status(400).json({ error: 'budget_min 必须为非负数字' });
      sql += ' AND pr.budget >= ?';
      params.push(min);
    }
    if (budget_max !== undefined) {
      const max = parseFloat(budget_max);
      if (isNaN(max) || max < 0) return res.status(400).json({ error: 'budget_max 必须为非负数字' });
      sql += ' AND pr.budget <= ?';
      params.push(max);
    }
    if (expected_date_from) {
      sql += ' AND pr.expected_date >= ?';
      params.push(expected_date_from);
    }
    if (expected_date_to) {
      sql += ' AND pr.expected_date <= ?';
      params.push(expected_date_to);
    }
    if (supplier_id) {
      sql += ' AND po.supplier_id = ?';
      params.push(parseInt(supplier_id, 10));
    }
    if (supplier_name) {
      sql += ' AND s.name LIKE ?';
      params.push(`%${supplier_name}%`);
    }
    if (logistics_status) {
      if (!LOGISTICS_STATUSES.includes(logistics_status)) {
        return res.status(400).json({ error: `无效的物流状态，允许值：${LOGISTICS_STATUSES.join(', ')}` });
      }
      sql += ' AND po.logistics_status = ?';
      params.push(logistics_status);
    }

    sql += ' ORDER BY pr.created_at DESC';
    const rows = queryAll(db, sql, params);
    res.json({ data: rows, total: rows.length, budget_threshold: BUDGET_THRESHOLD });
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
    res.json({ data: buildRequestWithDetail(db, row) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getStatistics(req, res) {
  try {
    const db = await getDb();

    const pendingL1 = queryGet(db, `
      SELECT COUNT(*) AS count, COALESCE(SUM(budget), 0) AS total_budget
      FROM procurement_requests WHERE status = 'pending_l1'
    `, []);

    const pendingL2 = queryGet(db, `
      SELECT COUNT(*) AS count, COALESCE(SUM(budget), 0) AS total_budget
      FROM procurement_requests WHERE status = 'pending_l2'
    `, []);

    const orderedNotReceived = queryGet(db, `
      SELECT COUNT(DISTINCT pr.id) AS count, COALESCE(SUM(pr.budget), 0) AS total_budget
      FROM procurement_requests pr
      LEFT JOIN purchase_orders po ON pr.id = po.request_id
      WHERE pr.status IN ('ordered', 'partial_received')
    `, []);

    const byDepartment = queryAll(db, `
      SELECT department,
             COUNT(*) AS total_count,
             COALESCE(SUM(CASE WHEN status = 'pending_l1' THEN 1 ELSE 0 END), 0) AS pending_l1_count,
             COALESCE(SUM(CASE WHEN status = 'pending_l2' THEN 1 ELSE 0 END), 0) AS pending_l2_count,
             COALESCE(SUM(CASE WHEN status = 'received' THEN 1 ELSE 0 END), 0) AS received_count,
             COALESCE(SUM(budget), 0) AS total_budget,
             COALESCE(SUM(CASE WHEN status = 'received' THEN budget ELSE 0 END), 0) AS received_budget
      FROM procurement_requests
      GROUP BY department
      ORDER BY total_budget DESC
    `, []);

    const bySupplier = queryAll(db, `
      SELECT s.id AS supplier_id, s.name AS supplier_name,
             COUNT(DISTINCT po.request_id) AS order_count,
             COALESCE(SUM(pr.budget), 0) AS total_budget,
             COALESCE(SUM(CASE WHEN po.logistics_status = 'arrived' THEN 1 ELSE 0 END), 0) AS arrived_count,
             COALESCE(SUM(CASE WHEN po.logistics_status = 'abnormal' THEN 1 ELSE 0 END), 0) AS abnormal_count
      FROM purchase_orders po
      LEFT JOIN suppliers s ON po.supplier_id = s.id
      LEFT JOIN procurement_requests pr ON po.request_id = pr.id
      GROUP BY s.id, s.name
      ORDER BY total_budget DESC
    `, []);

    const abnormalCount = queryGet(db, `
      SELECT COUNT(*) AS count
      FROM purchase_orders
      WHERE logistics_status = 'abnormal'
    `, []);

    const overall = queryGet(db, `
      SELECT COUNT(*) AS total_requests,
             COALESCE(SUM(budget), 0) AS total_budget,
             COALESCE(SUM(CASE WHEN status = 'received' THEN budget ELSE 0 END), 0) AS received_budget,
             COALESCE(SUM(CASE WHEN status = 'rejected' THEN budget ELSE 0 END), 0) AS rejected_budget
      FROM procurement_requests
    `, []);

    res.json({
      data: {
        budget_threshold: BUDGET_THRESHOLD,
        pending_l1: { count: pendingL1.count, amount: pendingL1.total_budget },
        pending_l2: { count: pendingL2.count, amount: pendingL2.total_budget },
        ordered_not_received: { count: orderedNotReceived.count, amount: orderedNotReceived.total_budget },
        abnormal_orders: { count: abnormalCount.count },
        by_department: byDepartment,
        by_supplier: bySupplier,
        overall: overall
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

    const logs = queryAll(db, 'SELECT * FROM status_logs WHERE request_id = ? ORDER BY created_at ASC, id ASC', [requestId]);
    res.json({ data: logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  validate,
  VALID_STATUSES,
  STATUS_TRANSITIONS,
  BUDGET_THRESHOLD,
  createRequest,
  approveL1,
  approveL2,
  rejectRequest,
  markOrdered,
  listRequests,
  getRequest,
  getStatistics,
  getStatusLogs
};
