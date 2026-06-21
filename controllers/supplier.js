const { validationResult } = require('express-validator');
const { getDb, queryAll, queryGet, queryRun, saveDb } = require('../db/init');

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ error: 'Validation failed', details: errors.array() });
  }
  next();
}

async function createSupplier(req, res) {
  try {
    const db = await getDb();
    const { name, contact_person, phone, main_category, rating } = req.body;

    const existing = queryGet(db, 'SELECT id FROM suppliers WHERE name = ?', [name]);
    if (existing) {
      return res.status(400).json({ error: '供应商名称已存在' });
    }

    const id = queryRun(db,
      `INSERT INTO suppliers (name, contact_person, phone, main_category, rating)
       VALUES (?, ?, ?, ?, ?)`,
      [name, contact_person, phone, main_category, rating || 3]
    );

    const row = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    res.status(201).json({ message: '供应商已创建', data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function listSuppliers(req, res) {
  try {
    const db = await getDb();
    const { enabled, main_category, name } = req.query;

    let sql = 'SELECT * FROM suppliers WHERE 1=1';
    const params = [];

    if (enabled !== undefined) {
      sql += ' AND enabled = ?';
      params.push(enabled === 'true' || enabled === '1' ? 1 : 0);
    }
    if (main_category) {
      sql += ' AND main_category = ?';
      params.push(main_category);
    }
    if (name) {
      sql += ' AND name LIKE ?';
      params.push(`%${name}%`);
    }

    sql += ' ORDER BY rating DESC, created_at DESC';
    const rows = queryAll(db, sql, params);
    res.json({ data: rows, total: rows.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function getSupplier(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const row = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ error: '供应商不存在' });
    res.json({ data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function updateSupplier(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { name, contact_person, phone, main_category, rating } = req.body;

    const existing = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: '供应商不存在' });

    if (name && name !== existing.name) {
      const dup = queryGet(db, 'SELECT id FROM suppliers WHERE name = ? AND id != ?', [name, id]);
      if (dup) return res.status(400).json({ error: '供应商名称已存在' });
    }

    const finalName = name || existing.name;
    const finalContact = contact_person || existing.contact_person;
    const finalPhone = phone || existing.phone;
    const finalCategory = main_category || existing.main_category;
    const finalRating = rating !== undefined ? rating : existing.rating;

    db.run(
      `UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, main_category = ?, rating = ?,
       updated_at = datetime('now','localtime') WHERE id = ?`,
      [finalName, finalContact, finalPhone, finalCategory, finalRating, id]
    );
    saveDb();

    const row = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    res.json({ message: '供应商已更新', data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function setSupplierEnabled(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);
    const { enabled } = req.body;

    const existing = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: '供应商不存在' });

    const val = enabled ? 1 : 0;
    db.run(
      `UPDATE suppliers SET enabled = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      [val, id]
    );
    saveDb();

    const row = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    res.json({ message: enabled ? '供应商已启用' : '供应商已禁用', data: row });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

async function deleteSupplier(req, res) {
  try {
    const db = await getDb();
    const id = parseInt(req.params.id, 10);

    const existing = queryGet(db, 'SELECT * FROM suppliers WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: '供应商不存在' });

    const inUse = queryGet(db, 'SELECT COUNT(*) AS cnt FROM purchase_orders WHERE supplier_id = ?', [id]);
    if (inUse && inUse.cnt > 0) {
      return res.status(400).json({ error: '该供应商有关联采购单，无法删除，请先禁用' });
    }

    db.run('DELETE FROM suppliers WHERE id = ?', [id]);
    saveDb();
    res.json({ message: '供应商已删除' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

module.exports = {
  validate,
  createSupplier,
  listSuppliers,
  getSupplier,
  updateSupplier,
  setSupplierEnabled,
  deleteSupplier
};
