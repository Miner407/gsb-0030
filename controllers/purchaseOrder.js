const { validationResult } = require('express-validator');
const { getDb, queryAll, queryGet, queryRun, saveDb, generatePoNumber, LOGISTICS_STATUSES } = require('../db/init');

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }
  next();
}

function buildOrderDetail(db, po) {
  if (!po) return null;
  const supplier = queryGet(db, 'SELECT id, name, contact_person, phone, main_category, rating FROM suppliers WHERE id = ?', [po.supplier_id]);
  const request = queryGet(db, 'SELECT id, item, quantity, budget, purpose, expected_date, department, applicant, status, received_quantity FROM procurement_requests WHERE id = ?', [po.request_id]);
  return { ...po, supplier, request };
}

async function createPurchaseOrder(req, res) {
  try {
    const db = await getDb();
    const { request_id, supplier_id, expected_arrival_date } = req.body;

    const request = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [request_id]);
    if (!request) return res.status(404).json({ error: '采购申请不存在' });
    if (request.status !== 'approved') {
      return res.status(400).json({ error: `仅状态为 approved 的采购申请可生成采购单，当前状态：${request.status}` });
    }

    const existingPo = queryGet(db, 'SELECT id FROM purchase_orders WHERE request_id = ?', [request_id]);
    if (existingPo) return res.status(400).json({ error: '该采购申请已关联采购单' });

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
    const id = queryRun(db,
      `INSERT INTO purchase_orders (po_number, request_id, supplier_id, order_date, expected_arrival_date)
       VALUES (?, ?, ?, ?, ?)`,
      [poNumber, request_id, supplier_id, orderDate, expected_arrival_date]
    );

    db.run("UPDATE procurement_requests SET status = 'ordered', updated_at = datetime('now','localtime') WHERE id = ?", [request_id]);
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [request_id, request.status, 'ordered', req.body.operator || 'system', `生成采购单：${poNumber}，供应商：${supplier.name}`]
    );
    saveDb();

    const po = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    res.status(201).json({ message: '采购单已生成', data: buildOrderDetail(db, po) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listPurchaseOrders(req, res) {
  try {
    const db = await getDb();
    const { supplier_id, logistics_status, order_date_from, order_date_to, expected_arrival_from, expected_arrival_to, request_id } = req.query;

    let sql = `SELECT po.*, s.name AS supplier_name, pr.department, pr.item, pr.quantity AS request_quantity, pr.status AS request_status
               FROM purchase_orders po
               LEFT JOIN suppliers s ON po.supplier_id = s.id
               LEFT JOIN procurement_requests pr ON po.request_id = pr.id
               WHERE 1=1`;
    const params = [];

    if (supplier_id) {
      sql += ' AND po.supplier_id = ?';
      params.push(parseInt(supplier_id, 10));
    }
    if (request_id) {
      sql += ' AND po.request_id = ?';
      params.push(parseInt(request_id, 10));
    }
    if (logistics_status) {
      if (!LOGISTICS_STATUSES.includes(logistics_status)) {
        return res.status(400).json({ error: `无效的物流状态，允许值：${LOGISTICS_STATUSES.join(', ')}` });
      }
      sql += ' AND po.logistics_status = ?';
      params.push(logistics_status);
    }
    if (order_date_from) {
      sql += ' AND po.order_date >= ?';
      params.push(order_date_from);
    }
    if (order_date_to) {
      sql += ' AND po.order_date <= ?';
      params.push(order_date_to);
    }
    if (expected_arrival_from) {
      sql += ' AND po.expected_arrival_date >= ?';
      params.push(expected_arrival_from);
    }
    if (expected_arrival_to) {
      sql += ' AND po.expected_arrival_date <= ?';
      params.push(expected_arrival_to);
    }

    sql += ' ORDER BY po.created_at DESC';
    const rows = queryAll(db, sql, params);
    res.json({ data: rows, total: rows.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getPurchaseOrder(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const po = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    if (!po) return res.status(404).json({ error: '采购单不存在' });
    res.json({ data: buildOrderDetail(db, po) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateLogisticsStatus(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { logistics_status, operator, remark } = req.body;

    const po = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    if (!po) return res.status(404).json({ error: '采购单不存在' });

    if (!LOGISTICS_STATUSES.includes(logistics_status)) {
      return res.status(400).json({ error: `无效的物流状态，允许值：${LOGISTICS_STATUSES.join(', ')}` });
    }

    db.run(
      `UPDATE purchase_orders SET logistics_status = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      [logistics_status, id]
    );

    const request = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [po.request_id]);
    const logRemark = remark ? `物流状态变更为 ${logistics_status}：${remark}` : `物流状态变更为 ${logistics_status}`;
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [po.request_id, request.status, request.status, operator || 'system', logRemark]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    res.json({ message: '物流状态已更新', data: buildOrderDetail(db, updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function acceptArrival(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { actual_quantity, inspector, inspection_remark } = req.body;

    const po = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    if (!po) return res.status(404).json({ error: '采购单不存在' });

    const request = queryGet(db, 'SELECT * FROM procurement_requests WHERE id = ?', [po.request_id]);
    if (!request) return res.status(404).json({ error: '关联采购申请不存在' });

    const remaining = request.quantity - request.received_quantity;
    if (remaining <= 0) {
      return res.status(400).json({ error: '该采购申请已全部到货，无需再次验收' });
    }
    if (actual_quantity <= 0) {
      return res.status(400).json({ error: '实际到货数量必须大于 0' });
    }
    if (actual_quantity > remaining) {
      return res.status(400).json({
        error: `到货数量超出申请数量：本次到货 ${actual_quantity}，剩余待验收 ${remaining}，总申请 ${request.quantity}`
      });
    }

    const newReceivedQty = request.received_quantity + actual_quantity;
    const newPoActualQty = po.actual_quantity + actual_quantity;
    const inspectionDate = new Date().toISOString().split('T')[0];

    let newRequestStatus;
    let newLogisticsStatus;
    if (newReceivedQty >= request.quantity) {
      newRequestStatus = 'received';
      newLogisticsStatus = 'arrived';
    } else {
      newRequestStatus = 'partial_received';
      newLogisticsStatus = 'partial_arrival';
    }

    db.run(
      `UPDATE purchase_orders SET
         logistics_status = ?,
         actual_quantity = ?,
         inspector = ?,
         inspection_remark = ?,
         inspection_date = ?,
         updated_at = datetime('now','localtime')
       WHERE id = ?`,
      [newLogisticsStatus, newPoActualQty, inspector, inspection_remark || '', inspectionDate, id]
    );

    db.run(
      `UPDATE procurement_requests SET
         status = ?,
         received_quantity = ?,
         updated_at = datetime('now','localtime')
       WHERE id = ?`,
      [newRequestStatus, newReceivedQty, request.id]
    );

    const statusRemark = `到货验收：本次 ${actual_quantity}，累计 ${newReceivedQty}/${request.quantity}${inspection_remark ? '；' + inspection_remark : ''}`;
    db.run(
      `INSERT INTO status_logs (request_id, old_status, new_status, operator, remark)
       VALUES (?, ?, ?, ?, ?)`,
      [request.id, request.status, newRequestStatus, inspector, statusRemark]
    );
    saveDb();

    const updatedPo = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    res.json({
      message: newRequestStatus === 'received' ? '已完成全部到货验收' : '部分到货验收完成',
      data: buildOrderDetail(db, updatedPo)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updatePurchaseOrder(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { expected_arrival_date, supplier_id } = req.body;

    const po = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    if (!po) return res.status(404).json({ error: '采购单不存在' });

    let finalSupplierId = po.supplier_id;
    if (supplier_id !== undefined && supplier_id !== po.supplier_id) {
      const supplier = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [supplier_id]);
      if (!supplier) return res.status(404).json({ error: '新供应商不存在' });
      if (!supplier.enabled) return res.status(400).json({ error: '新供应商已被禁用' });
      finalSupplierId = supplier_id;
    }

    const finalExpected = expected_arrival_date || po.expected_arrival_date;

    db.run(
      `UPDATE purchase_orders SET supplier_id = ?, expected_arrival_date = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      [finalSupplierId, finalExpected, id]
    );
    saveDb();

    const updated = queryGet(db, 'SELECT * FROM purchase_orders WHERE id = ?', [id]);
    res.json({ message: '采购单已更新', data: buildOrderDetail(db, updated) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  validate,
  createPurchaseOrder,
  listPurchaseOrders,
  getPurchaseOrder,
  updateLogisticsStatus,
  acceptArrival,
  updatePurchaseOrder
};
