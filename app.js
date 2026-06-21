const express = require('express');
const { initDb } = require('./db/init');
const procurementRoutes = require('./routes/procurement');

const app = express();
const PORT = process.env.PORT || 3200;

app.use(express.json());

app.use('/api/procurement', procurementRoutes);

app.use((err, req, res, _next) => {
  console.error(err.stack);
  res.status(500).json({ error: '服务器内部错误' });
});

async function start() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`采购申请与到货验收系统已启动: http://localhost:${PORT}`);
    console.log(`API 基础路径: http://localhost:${PORT}/api/procurement`);
  });
}

start();

module.exports = app;
