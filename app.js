const express = require('express');
const { initDb } = require('./db/init');
const procurementRoutes = require('./routes/procurement');
const supplierRoutes = require('./routes/supplier');
const purchaseOrderRoutes = require('./routes/purchaseOrder');

const app = express();
const PORT = process.env.PORT || 3200;

app.use(express.json());

app.use('/api/procurement', procurementRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/purchase-orders', purchaseOrderRoutes);

app.use((err, req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ error: '服务器内部错误' });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`采购申请与到货验收系统已启动: http://localhost:${PORT}`);
    console.log(`采购申请 API: http://localhost:${PORT}/api/procurement`);
    console.log(`供应商管理 API: http://localhost:${PORT}/api/suppliers`);
    console.log(`采购单管理 API: http://localhost:${PORT}/api/purchase-orders`);
  });
}

start();

module.exports = app;
