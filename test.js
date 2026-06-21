const http = require('http');

let passed = 0;
let failed = 0;
const failures = [];

function assert(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    const msg = detail ? `${name} - ${detail}` : name;
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function request(method, fullPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const url = new URL(fullPath, 'http://localhost:3200');
    const options = {
      hostname: url.hostname,
      port: url.port || 3200,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    if (data) options.headers['Content-Length'] = Buffer.byteLength(data);

    const req = http.request(options, (res) => {
      let chunk = '';
      res.on('data', (d) => { chunk += d; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(chunk) }); }
        catch { resolve({ status: res.statusCode, body: chunk }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const FUTURE = () => {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split('T')[0];
};
const FUTURE2 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 60);
  return d.toISOString().split('T')[0];
};
const FUTURE3 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 90);
  return d.toISOString().split('T')[0];
};

async function run() {
  console.log('='.repeat(60));
  console.log('采购申请与到货验收系统 - 综合测试套件');
  console.log('='.repeat(60));

  // ============== 供应商管理 ==============
  console.log('\n【1】供应商管理测试');
  let sup1, sup2, sup3;

  console.log('\n  1.1 创建供应商');
  const s1 = await request('POST', '/api/suppliers/', {
    name: '联想供应商A', contact_person: '王经理', phone: '13800138001',
    main_category: '办公设备', rating: 5
  });
  assert('创建成功返回 201', s1.status === 201, `got ${s1.status}`);
  assert('返回供应商数据', s1.body && s1.body.data && s1.body.data.id, 'missing data');
  assert('名称正确', s1.body.data.name === '联想供应商A');
  assert('评级正确', s1.body.data.rating === 5);
  assert('默认为启用状态', s1.body.data.enabled === 1);
  sup1 = s1.body.data;

  const s2 = await request('POST', '/api/suppliers/', {
    name: '得力文具', contact_person: '李经理', phone: '13800138002',
    main_category: '办公文具', rating: 4
  });
  assert('创建第二个供应商成功', s2.status === 201);
  sup2 = s2.body.data;

  const s3 = await request('POST', '/api/suppliers/', {
    name: '戴尔授权商', contact_person: '赵经理', phone: '13800138003',
    main_category: '办公设备', rating: 3
  });
  assert('创建第三个供应商成功', s3.status === 201);
  sup3 = s3.body.data;

  console.log('\n  1.2 供应商名称唯一性校验');
  const sDup = await request('POST', '/api/suppliers/', {
    name: '联想供应商A', contact_person: 'X', phone: '111', main_category: 'X'
  });
  assert('重复名称返回 400', sDup.status === 400, `got ${sDup.status}`);

  console.log('\n  1.3 供应商字段校验');
  const sBad = await request('POST', '/api/suppliers/', {
    name: '', contact_person: '', phone: '', main_category: ''
  });
  assert('空字段返回 400（验证失败）', sBad.status === 400, `got ${sBad.status}`);

  const sBadRating = await request('POST', '/api/suppliers/', {
    name: '测试评级', contact_person: 'x', phone: 'x', main_category: 'x', rating: 9
  });
  assert('评级超出范围返回 400', sBadRating.status === 400, `got ${sBadRating.status}`);

  console.log('\n  1.4 供应商列表');
  const sList = await request('GET', '/api/suppliers/');
  assert('列表返回 200', sList.status === 200);
  assert('列表至少 3 条', sList.body.data.length >= 3);

  console.log('\n  1.5 按主营品类筛选');
  const sCat = await request('GET', '/api/suppliers/?main_category=办公设备');
  assert('办公设备供应商数量为 2', sCat.body.data.length === 2, `got ${sCat.body.data.length}`);

  console.log('\n  1.6 按名称模糊搜索');
  const sSearch = await request('GET', '/api/suppliers/?name=得力');
  assert('搜索得力返回 1 条', sSearch.body.data.length === 1);
  assert('名称匹配', sSearch.body.data[0].name === '得力文具');

  console.log('\n  1.7 查询单个供应商');
  const sGet = await request('GET', `/api/suppliers/${sup1.id}`);
  assert('查询返回 200', sGet.status === 200);
  assert('ID 匹配', sGet.body.data.id === sup1.id);
  assert('联系人正确', sGet.body.data.contact_person === '王经理');

  const sGet404 = await request('GET', '/api/suppliers/99999');
  assert('不存在供应商返回 404', sGet404.status === 404);

  console.log('\n  1.8 更新供应商');
  const sUpd = await request('PUT', `/api/suppliers/${sup1.id}`, {
    contact_person: '王总', rating: 4
  });
  assert('更新成功返回 200', sUpd.status === 200);
  assert('联系人已更新', sUpd.body.data.contact_person === '王总');
  assert('评级已更新', sUpd.body.data.rating === 4);
  assert('名称保持不变', sUpd.body.data.name === '联想供应商A');

  console.log('\n  1.9 禁用供应商');
  const sDis = await request('PUT', `/api/suppliers/${sup3.id}/enabled`, { enabled: false });
  assert('禁用成功返回 200', sDis.status === 200);
  assert('禁用状态正确', sDis.body.data.enabled === 0);

  const sEnList = await request('GET', '/api/suppliers/?enabled=true');
  assert('启用状态筛选仅 2 条', sEnList.body.data.length === 2);

  const sDisList = await request('GET', '/api/suppliers/?enabled=false');
  assert('禁用状态筛选为 1 条', sDisList.body.data.length === 1);

  console.log('\n  1.10 重新启用供应商');
  const sEn = await request('PUT', `/api/suppliers/${sup3.id}/enabled`, { enabled: true });
  assert('重新启用成功', sEn.body.data.enabled === 1);
  // 禁用 sup3 用于后续"禁用供应商下单拦截"测试
  await request('PUT', `/api/suppliers/${sup3.id}/enabled`, { enabled: false });

  // ============== 普通审批流程（预算 <= 阈值） ==============
  console.log('\n【2】普通审批流程（预算 50000 以下）');
  let reqIdNormal;

  console.log('\n  2.1 提交普通预算采购申请');
  const r1 = await request('POST', '/api/procurement/', {
    item: '办公电脑', quantity: 5, budget: 25000,
    purpose: '研发部新员工配备', expected_date: FUTURE(),
    department: '研发部', applicant: '张三'
  });
  assert('提交成功返回 201', r1.status === 201);
  assert('初始状态为 pending_l1', r1.body.data.status === 'pending_l1', `got ${r1.body.data.status}`);
  assert('计算单价正确', r1.body.data.unit_price === 5000, `got ${r1.body.data.unit_price}`);
  assert('received_quantity 初始为 0', r1.body.data.received_quantity === 0);
  reqIdNormal = r1.body.data.id;

  console.log('\n  2.2 提交合理性校验 - 日期不能过去');
  const rBadDate = await request('POST', '/api/procurement/', {
    item: 'A', quantity: 1, budget: 100, purpose: 'T',
    expected_date: '2020-01-01', department: 'D', applicant: 'X'
  });
  assert('过去日期返回 400', rBadDate.status === 400, `got ${rBadDate.status}`);

  console.log('\n  2.3 合理性校验 - 预算/数量不匹配（单价过低）');
  const rBadBudget = await request('POST', '/api/procurement/', {
    item: 'A', quantity: 100, budget: 0.5, purpose: 'T',
    expected_date: FUTURE(), department: 'D', applicant: 'X'
  });
  assert('单价过低返回 400', rBadBudget.status === 400, `got ${rBadBudget.status}`);

  console.log('\n  2.4 合理性校验 - 数量过大');
  const rBadQty = await request('POST', '/api/procurement/', {
    item: 'A', quantity: 9999999, budget: 1000000, purpose: 'T',
    expected_date: FUTURE(), department: 'D', applicant: 'X'
  });
  assert('数量过大返回 400', rBadQty.status === 400, `got ${rBadQty.status}`);

  console.log('\n  2.5 字段必填校验');
  const rBadFields = await request('POST', '/api/procurement/', {
    item: '', quantity: -1, budget: 0
  });
  assert('必填字段缺失返回 400', rBadFields.status === 400);

  console.log('\n  2.6 一级审批普通预算申请');
  const a1 = await request('PUT', `/api/procurement/${reqIdNormal}/approve-l1`, { operator: '管理员A' });
  assert('审批成功返回 200', a1.status === 200);
  assert('普通预算直接进入 approved（跳过二级）', a1.body.data.status === 'approved', `got ${a1.body.data.status}`);

  console.log('\n  2.7 重复审批拦截');
  const a1Dup = await request('PUT', `/api/procurement/${reqIdNormal}/approve-l1`, { operator: '管理员A' });
  assert('重复一级审批返回 400', a1Dup.status === 400);

  // ============== 超预算二级审批流程 ==============
  console.log('\n【3】超预算二级审批流程（预算 > 50000）');
  let reqIdBig;

  console.log('\n  3.1 提交超预算采购申请');
  const r2 = await request('POST', '/api/procurement/', {
    item: '服务器', quantity: 2, budget: 120000,
    purpose: '数据中心扩容', expected_date: FUTURE2(),
    department: '运维部', applicant: '李四'
  });
  assert('提交成功返回 201', r2.status === 201);
  assert('初始状态为 pending_l1', r2.body.data.status === 'pending_l1');
  reqIdBig = r2.body.data.id;

  console.log('\n  3.2 一级审批超预算申请 → 进入二级审批');
  const a2l1 = await request('PUT', `/api/procurement/${reqIdBig}/approve-l1`, { operator: '管理员A' });
  assert('一级审批成功', a2l1.status === 200);
  assert('状态变为 pending_l2', a2l1.body.data.status === 'pending_l2', `got ${a2l1.body.data.status}`);

  console.log('\n  3.3 在二级审批状态尝试一级审批 → 被拦截');
  const a2l1Bad = await request('PUT', `/api/procurement/${reqIdBig}/approve-l1`, { operator: '管理员A' });
  assert('错误级别审批返回 400', a2l1Bad.status === 400);

  console.log('\n  3.4 二级审批操作人不能为空');
  const a2l2NoOp = await request('PUT', `/api/procurement/${reqIdBig}/approve-l2`, {});
  assert('缺少操作人返回 400', a2l2NoOp.status === 400);

  console.log('\n  3.5 二级审批通过 → approved');
  const a2l2 = await request('PUT', `/api/procurement/${reqIdBig}/approve-l2`, { operator: '总监B' });
  assert('二级审批成功', a2l2.status === 200);
  assert('最终状态为 approved', a2l2.body.data.status === 'approved', `got ${a2l2.body.data.status}`);

  console.log('\n  3.6 未审批状态不能直接二级审批');
  const r2b = await request('POST', '/api/procurement/', {
    item: '存储设备', quantity: 3, budget: 80000,
    purpose: '备份', expected_date: FUTURE3(),
    department: '运维部', applicant: '王五'
  });
  const aBadL2 = await request('PUT', `/api/procurement/${r2b.body.data.id}/approve-l2`, { operator: '总监B' });
  assert('未经过一级审批直接走二级返回 400', aBadL2.status === 400);

  // ============== 驳回必填原因 ==============
  console.log('\n【4】驳回必填原因测试');

  console.log('\n  4.1 驳回不填原因 → 被拦截');
  const rej1 = await request('PUT', `/api/procurement/${r2b.body.data.id}/reject`, { operator: '管理员A' });
  assert('缺少驳回原因返回 400', rej1.status === 400, `got ${rej1.status}`);
  assert('错误信息提示原因必填', rej1.body && (rej1.body.error || (rej1.body.details && rej1.body.details.length > 0)));

  console.log('\n  4.2 驳回原因空白字符串 → 被拦截');
  const rej2 = await request('PUT', `/api/procurement/${r2b.body.data.id}/reject`, {
    operator: '管理员A', rejection_reason: '   '
  });
  assert('空白原因返回 400', rej2.status === 400, `got ${rej2.status}`);

  console.log('\n  4.3 填原因驳回成功');
  const rej3 = await request('PUT', `/api/procurement/${r2b.body.data.id}/reject`, {
    operator: '管理员A', rejection_reason: '现有存储仍可使用，暂不需要采购'
  });
  assert('驳回成功返回 200', rej3.status === 200);
  assert('状态变为 rejected', rej3.body.data.status === 'rejected');
  assert('rejection_reason 字段已记录', rej3.body.data.rejection_reason === '现有存储仍可使用，暂不需要采购');

  console.log('\n  4.4 状态日志中记录驳回原因');
  const logs1 = await request('GET', `/api/procurement/${r2b.body.data.id}/logs`);
  assert('状态日志查询成功', logs1.status === 200);
  const rejLog = logs1.body.data.find(l => l.new_status === 'rejected');
  assert('存在驳回状态日志', !!rejLog);
  assert('日志 remark 中包含驳回原因', rejLog.remark && rejLog.remark.includes('现有存储仍可使用'));

  console.log('\n  4.5 已驳回的申请不能审批');
  const rejAfter = await request('PUT', `/api/procurement/${r2b.body.data.id}/approve-l1`, { operator: '管理员A' });
  assert('已驳回状态审批返回 400', rejAfter.status === 400);

  console.log('\n  4.6 二级审批状态下的驳回');
  const r2c = await request('POST', '/api/procurement/', {
    item: '交换机', quantity: 5, budget: 60000,
    purpose: '网络升级', expected_date: FUTURE(),
    department: '运维部', applicant: '赵六'
  });
  await request('PUT', `/api/procurement/${r2c.body.data.id}/approve-l1`, { operator: '管理员A' });
  const rejL2 = await request('PUT', `/api/procurement/${r2c.body.data.id}/reject`, {
    operator: '总监B', rejection_reason: '预算过高，请重新选型'
  });
  assert('二级审批状态驳回成功', rejL2.status === 200);
  assert('驳回后状态为 rejected', rejL2.body.data.status === 'rejected');

  // ============== 生成采购单（必须选供应商） ==============
  console.log('\n【5】生成采购单测试（必须选供应商）');

  console.log('\n  5.1 未审批不能下单');
  const rOrdBad = await request('PUT', `/api/procurement/${r2c.body.data.id}/order`, {
    operator: '采购员A', supplier_id: sup1.id, expected_arrival_date: FUTURE()
  });
  assert('未审批下单返回 400', rOrdBad.status === 400);

  console.log('\n  5.2 下单必须指定供应商');
  const rOrdNoSup = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', expected_arrival_date: FUTURE()
  });
  assert('缺少供应商ID返回 400', rOrdNoSup.status === 400);

  console.log('\n  5.3 下单必须指定预计到货日期');
  const rOrdNoDate = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', supplier_id: sup1.id
  });
  assert('缺少预计到货日期返回 400', rOrdNoDate.status === 400);

  console.log('\n  5.4 供应商不存在');
  const rOrdBadSup = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', supplier_id: 99999, expected_arrival_date: FUTURE()
  });
  assert('供应商不存在返回 404', rOrdBadSup.status === 404);

  console.log('\n  5.5 使用禁用的供应商下单');
  const rOrdDis = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', supplier_id: sup3.id, expected_arrival_date: FUTURE()
  });
  assert('禁用供应商返回 400', rOrdDis.status === 400, `got ${rOrdDis.status}`);

  console.log('\n  5.6 成功生成采购单（普通申请）');
  const ord1 = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', supplier_id: sup1.id, expected_arrival_date: FUTURE()
  });
  assert('下单成功返回 200', ord1.status === 200);
  assert('状态变为 ordered', ord1.body.data.status === 'ordered');
  assert('包含采购单信息', ord1.body.data.purchase_order && ord1.body.data.purchase_order.po_number);
  assert('采购单供应商正确', ord1.body.data.purchase_order.supplier_id === sup1.id);
  assert('采购单有下单日期', !!ord1.body.data.purchase_order.order_date);
  assert('采购单有预计到货日期', !!ord1.body.data.purchase_order.expected_arrival_date);
  assert('物流初始为 pending_shipment', ord1.body.data.purchase_order.logistics_status === 'pending_shipment');

  console.log('\n  5.7 成功生成采购单（超预算申请）');
  const ord2 = await request('PUT', `/api/procurement/${reqIdBig}/order`, {
    operator: '采购员A', supplier_id: sup2.id, expected_arrival_date: FUTURE2()
  });
  assert('超预算下单成功返回 200', ord2.status === 200);
  assert('状态变为 ordered', ord2.body.data.status === 'ordered');
  const poBig = ord2.body.data.purchase_order;

  console.log('\n  5.8 采购单号唯一性');
  const poDup = await request('PUT', `/api/procurement/${reqIdNormal}/order`, {
    operator: '采购员A', supplier_id: sup1.id, expected_arrival_date: FUTURE()
  });
  assert('重复下单返回 400', poDup.status === 400);

  console.log('\n  5.9 采购单列表查询');
  const poList = await request('GET', '/api/purchase-orders/');
  assert('采购单列表返回 200', poList.status === 200);
  assert('列表有 2 条采购单', poList.body.data.length === 2, `got ${poList.body.data.length}`);

  console.log('\n  5.10 采购单详情（含关联信息）');
  const poDetail = await request('GET', `/api/purchase-orders/${poBig.id}`);
  assert('详情返回 200', poDetail.status === 200);
  assert('包含 supplier 嵌套', poDetail.body.data.supplier && poDetail.body.data.supplier.name === '得力文具');
  assert('包含 request 嵌套', poDetail.body.data.request && poDetail.body.data.request.item === '服务器');
  assert('包含 po_number', !!poDetail.body.data.po_number);

  // ============== 物流状态更新 ==============
  console.log('\n【6】物流状态更新');
  const poNormalId = ord1.body.data.purchase_order.id;
  const poBigId = poBig.id;

  console.log('\n  6.1 物流状态枚举校验');
  const lsBad = await request('PUT', `/api/purchase-orders/${poNormalId}/logistics`, {
    logistics_status: 'fake_status', operator: '物流员'
  });
  assert('无效物流状态返回 400', lsBad.status === 400);

  console.log('\n  6.2 更新为运输中');
  const ls1 = await request('PUT', `/api/purchase-orders/${poNormalId}/logistics`, {
    logistics_status: 'in_transit', operator: '物流员', remark: '已从北京仓库发出'
  });
  assert('运输中更新成功', ls1.status === 200);
  assert('物流状态变为 in_transit', ls1.body.data.logistics_status === 'in_transit');

  console.log('\n  6.3 更新为异常');
  const ls2 = await request('PUT', `/api/purchase-orders/${poBigId}/logistics`, {
    logistics_status: 'abnormal', operator: '物流员', remark: '物流车辆故障，预计延迟 3 天'
  });
  assert('异常状态更新成功', ls2.status === 200);
  assert('物流状态变为 abnormal', ls2.body.data.logistics_status === 'abnormal');

  console.log('\n  6.4 异常状态写入状态日志');
  const logsAbnormalCheck = await request('GET', `/api/procurement/${reqIdBig}/logs`);
  const abnormalLog = logsAbnormalCheck.body.data.find(l => l.remark && l.remark.includes('abnormal'));
  assert('异常物流状态已记录日志', !!abnormalLog);

  console.log('\n  6.5 修复异常 → 运输中');
  await request('PUT', `/api/purchase-orders/${poBigId}/logistics`, {
    logistics_status: 'in_transit', operator: '物流员', remark: '故障已修复，继续运输'
  });

  // ============== 到货验收 & 部分到货 ==============
  console.log('\n【7】到货验收与部分到货');

  console.log('\n  7.1 到货验收必填字段');
  const accNoQty = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    inspector: '仓管员A'
  });
  assert('缺少数量返回 400', accNoQty.status === 400);

  const accNoInsp = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 3
  });
  assert('缺少验收人返回 400', accNoInsp.status === 400);

  console.log('\n  7.2 超量验收拦截（申请 5 台，企图验收 10 台）');
  const accOver = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 10, inspector: '仓管员A', inspection_remark: '一次性全部送达'
  });
  assert('超量验收返回 400', accOver.status === 400, `got ${accOver.status}`);
  assert('错误信息包含剩余数量提示', accOver.body.error && accOver.body.error.includes('超出'));

  console.log('\n  7.3 部分到货（申请 5 台，先到 3 台）');
  const accPartial = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 3, inspector: '仓管员A', inspection_remark: '先到 3 台，剩余 2 台下周送达'
  });
  assert('部分到货成功', accPartial.status === 200);
  assert('申请状态变为 partial_received', accPartial.body.data.request.status === 'partial_received',
    `got ${accPartial.body.data.request.status}`);
  assert('申请 received_quantity = 3', accPartial.body.data.request.received_quantity === 3,
    `got ${accPartial.body.data.request.received_quantity}`);
  assert('物流状态变为 partial_arrival', accPartial.body.data.logistics_status === 'partial_arrival');
  assert('PO actual_quantity = 3', accPartial.body.data.actual_quantity === 3);
  assert('验收人已记录', accPartial.body.data.inspector === '仓管员A');

  console.log('\n  7.4 部分到货状态不能再次超量（申请 5 已到 3，剩余 2，企图验 5）');
  const accOver2 = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 5, inspector: '仓管员A'
  });
  assert('第二次超量拦截返回 400', accOver2.status === 400);

  console.log('\n  7.5 剩余数量验收完成（5-3=2，再到 2 台）');
  const accFull = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 2, inspector: '仓管员A', inspection_remark: '剩余 2 台已到，全部完成'
  });
  assert('完全到货成功', accFull.status === 200);
  assert('申请状态变为 received', accFull.body.data.request.status === 'received');
  assert('申请 received_quantity = 5', accFull.body.data.request.received_quantity === 5);
  assert('物流状态变为 arrived', accFull.body.data.logistics_status === 'arrived');
  assert('PO actual_quantity = 5', accFull.body.data.actual_quantity === 5);

  console.log('\n  7.6 全部到货后再验收被拦截');
  const accAfterFull = await request('PUT', `/api/purchase-orders/${poNormalId}/accept`, {
    actual_quantity: 1, inspector: '仓管员A'
  });
  assert('已全部到货后验收返回 400', accAfterFull.status === 400);

  console.log('\n  7.7 超预算采购单的一次性全部到货验收');
  const accBig = await request('PUT', `/api/purchase-orders/${poBigId}/accept`, {
    actual_quantity: 2, inspector: '仓管员B', inspection_remark: '服务器 2 台全部送达，已上架'
  });
  assert('超预算单全部到货成功', accBig.status === 200);
  assert('状态变为 received', accBig.body.data.request.status === 'received');
  assert('累计数量为 2', accBig.body.data.request.received_quantity === 2);

  // ============== 再创建几个申请用于筛选 & 统计 ==============
  console.log('\n【准备数据】创建更多申请用于筛选和统计');

  const rA = await request('POST', '/api/procurement/', {
    item: '打印纸', quantity: 100, budget: 3000,
    purpose: '日常办公', expected_date: FUTURE(),
    department: '行政部', applicant: '孙七'
  });
  const rB = await request('POST', '/api/procurement/', {
    item: '办公桌椅', quantity: 20, budget: 60000,
    purpose: '新办公区装修', expected_date: FUTURE2(),
    department: '行政部', applicant: '孙七'
  });
  const rC = await request('POST', '/api/procurement/', {
    item: '笔记本电脑', quantity: 10, budget: 80000,
    purpose: '销售部外勤', expected_date: FUTURE3(),
    department: '销售部', applicant: '周八'
  });
  const rD = await request('POST', '/api/procurement/', {
    item: '碎纸机', quantity: 2, budget: 4000,
    purpose: '办公', expected_date: FUTURE(),
    department: '财务部', applicant: '吴九'
  });

  // 审批 A（普通，已下单 + 运输中）
  await request('PUT', `/api/procurement/${rA.body.data.id}/approve-l1`, { operator: '管理员A' });
  const ordA = await request('PUT', `/api/procurement/${rA.body.data.id}/order`, {
    operator: '采购员A', supplier_id: sup2.id, expected_arrival_date: FUTURE()
  });
  await request('PUT', `/api/purchase-orders/${ordA.body.data.purchase_order.id}/logistics`, {
    logistics_status: 'in_transit', operator: '物流员'
  });

  // 审批 B（超预算，已下单 + 异常）
  await request('PUT', `/api/procurement/${rB.body.data.id}/approve-l1`, { operator: '管理员A' });
  await request('PUT', `/api/procurement/${rB.body.data.id}/approve-l2`, { operator: '总监B' });
  const ordB = await request('PUT', `/api/procurement/${rB.body.data.id}/order`, {
    operator: '采购员A', supplier_id: sup1.id, expected_arrival_date: FUTURE2()
  });
  await request('PUT', `/api/purchase-orders/${ordB.body.data.purchase_order.id}/logistics`, {
    logistics_status: 'abnormal', operator: '物流员', remark: '供应商产能不足'
  });

  // 审批 C（超预算，只过了 L1，现在 pending_l2）
  await request('PUT', `/api/procurement/${rC.body.data.id}/approve-l1`, { operator: '管理员A' });

  // D 保持 pending_l1

  // ============== 组合筛选 ==============
  console.log('\n【8】组合筛选接口测试');

  console.log('\n  8.1 按部门筛选（行政部）');
  const fDept = await request('GET', '/api/procurement/?department=' + encodeURIComponent('行政部'));
  assert('行政部申请数量 = 2', fDept.body.data.length === 2, `got ${fDept.body.data.length}`);

  console.log('\n  8.2 按状态筛选（pending_l1）');
  const fSt = await request('GET', '/api/procurement/?status=pending_l1');
  assert('待一级审批数量', fSt.body.data.length >= 1, `got ${fSt.body.data.length}`);
  fSt.body.data.forEach(r => assert('每条均为 pending_l1', r.status === 'pending_l1'));

  console.log('\n  8.3 按状态筛选（pending_l2）');
  const fSt2 = await request('GET', '/api/procurement/?status=pending_l2');
  assert('待二级审批数量 = 1', fSt2.body.data.length === 1, `got ${fSt2.body.data.length}`);

  console.log('\n  8.4 无效状态筛选拦截');
  const fStBad = await request('GET', '/api/procurement/?status=invalid');
  assert('无效状态返回 400', fStBad.status === 400);

  console.log('\n  8.5 预算区间筛选 [10000, 100000]');
  const fBd = await request('GET', '/api/procurement/?budget_min=10000&budget_max=100000');
  assert('区间内结果不为空', fBd.body.data.length >= 1);
  fBd.body.data.forEach(r => assert('预算在区间内', r.budget >= 10000 && r.budget <= 100000,
    `id=${r.id} budget=${r.budget}`));

  console.log('\n  8.6 期望到货日期范围');
  const from = FUTURE();
  const fDate = await request('GET', `/api/procurement/?expected_date_from=${from}`);
  assert('日期范围内结果不为空', fDate.body.data.length >= 1);

  console.log('\n  8.7 按供应商ID筛选（sup1=联想）');
  const fSup = await request('GET', `/api/procurement/?supplier_id=${sup1.id}`);
  assert('联想供应商的申请', fSup.body.data.length >= 1);
  fSup.body.data.forEach(r => assert('supplier_id 匹配', r.supplier_id === sup1.id));

  console.log('\n  8.8 按供应商名称模糊筛选（得力）');
  const fSupName = await request('GET', '/api/procurement/?supplier_name=' + encodeURIComponent('得力'));
  assert('得力相关申请', fSupName.body.data.length >= 1);

  console.log('\n  8.9 按物流状态筛选（异常 abnormal）');
  const fLs = await request('GET', '/api/procurement/?logistics_status=abnormal');
  assert('异常物流的申请 = 1', fLs.body.data.length === 1, `got ${fLs.body.data.length}`);
  assert('物流状态匹配', fLs.body.data[0].po_logistics_status === 'abnormal');

  console.log('\n  8.10 组合多条件（部门=行政部 + 状态=ordered + 预算区间）');
  const fMulti = await request('GET',
    '/api/procurement/?department=' + encodeURIComponent('行政部') +
    '&status=ordered&budget_min=1000&budget_max=200000');
  assert('多条件组合结果', fMulti.body.data.length >= 1);
  fMulti.body.data.forEach(r => {
    assert('部门匹配', r.department === '行政部');
    assert('状态匹配', r.status === 'ordered');
    assert('预算区间匹配', r.budget >= 1000 && r.budget <= 200000);
  });

  console.log('\n  8.11 采购单列表的组合筛选（按供应商 + 物流状态）');
  const poF = await request('GET',
    `/api/purchase-orders/?supplier_id=${sup2.id}&logistics_status=in_transit`);
  assert('采购单筛选结果', poF.body.data.length >= 1);

  // ============== 统计汇总 ==============
  console.log('\n【9】统计汇总接口测试');

  const st = await request('GET', '/api/procurement/stats');
  assert('统计返回 200', st.status === 200);
  const S = st.body.data;

  console.log('\n  9.1 阈值配置返回');
  assert('包含 budget_threshold', S.budget_threshold === 50000, `got ${S.budget_threshold}`);

  console.log('\n  9.2 待一级审批金额和数量');
  assert('pending_l1 数量', S.pending_l1.count >= 1, `got ${S.pending_l1.count}`);
  assert('pending_l1 金额非负', S.pending_l1.amount >= 0);
  console.log(`    待一级审批: ${S.pending_l1.count} 单, 金额 ${S.pending_l1.amount}`);

  console.log('\n  9.3 待二级审批金额和数量');
  assert('pending_l2 数量 = 1', S.pending_l2.count === 1, `got ${S.pending_l2.count}`);
  assert('pending_l2 金额 = 80000', S.pending_l2.amount === 80000, `got ${S.pending_l2.amount}`);
  console.log(`    待二级审批: ${S.pending_l2.count} 单, 金额 ${S.pending_l2.amount}`);

  console.log('\n  9.4 已下单未到货金额');
  assert('ordered_not_received 数量', S.ordered_not_received.count >= 2, `got ${S.ordered_not_received.count}`);
  assert('ordered_not_received 金额', S.ordered_not_received.amount > 0);
  console.log(`    已下单未到货: ${S.ordered_not_received.count} 单, 金额 ${S.ordered_not_received.amount}`);

  console.log('\n  9.5 异常采购单数量');
  assert('异常采购单 = 1', S.abnormal_orders.count === 1, `got ${S.abnormal_orders.count}`);
  console.log(`    异常采购单: ${S.abnormal_orders.count} 单`);

  console.log('\n  9.6 按部门汇总');
  assert('by_department 非空数组', Array.isArray(S.by_department) && S.by_department.length > 0);
  const deptAdmin = S.by_department.find(d => d.department === '行政部');
  assert('行政部存在', !!deptAdmin);
  assert('行政部总申请数 = 2', deptAdmin.total_count === 2, `got ${deptAdmin.total_count}`);
  assert('行政部 received_count 合理', deptAdmin.received_count !== undefined);
  console.log('    部门汇总:', JSON.stringify(S.by_department));

  console.log('\n  9.7 按供应商汇总');
  assert('by_supplier 非空数组', Array.isArray(S.by_supplier) && S.by_supplier.length >= 2);
  const supA = S.by_supplier.find(s => s.supplier_name === '联想供应商A');
  assert('联想供应商存在', !!supA);
  assert('联想供应商订单数', supA.order_count >= 2);
  assert('联想供应商异常数 = 1', supA.abnormal_count === 1, `got ${supA.abnormal_count}`);
  const supDL = S.by_supplier.find(s => s.supplier_name === '得力文具');
  assert('得力文具存在', !!supDL);
  console.log('    供应商汇总:', JSON.stringify(S.by_supplier));

  console.log('\n  9.8 总体统计');
  assert('overall 总申请数 >= 8', S.overall.total_requests >= 8, `got ${S.overall.total_requests}`);
  assert('overall 总预算 > 0', S.overall.total_budget > 0);
  console.log('    总体:', JSON.stringify(S.overall));

  // ============== 状态日志查询 ==============
  console.log('\n【10】状态变更日志查询');

  console.log('\n  10.1 普通流程完整日志');
  const logsNormal = await request('GET', `/api/procurement/${reqIdNormal}/logs`);
  assert('日志查询成功', logsNormal.status === 200);
  assert('日志条数 >= 5（提交→审批→下单→物流变更→部分到货→全部到货）',
    logsNormal.body.data.length >= 5, `got ${logsNormal.body.data.length}`);
  assert('首条日志 old_status 为 null', logsNormal.body.data[0].old_status === null);
  assert('首条 new_status 为 pending_l1', logsNormal.body.data[0].new_status === 'pending_l1');
  assert('日志按时间升序', logsNormal.body.data.every((l, i, a) =>
    i === 0 || l.created_at >= a[i - 1].created_at));

  console.log('\n  10.2 日志包含完整审批链');
  const findLog = (s) => logsNormal.body.data.find(l => l.new_status === s);
  assert('pending_l1 → approved 转换日志存在', !!findLog('approved'));
  assert('ordered 状态日志存在', !!findLog('ordered'));
  assert('partial_received 日志存在', !!findLog('partial_received'));
  assert('received 日志存在', !!findLog('received'));
  const orderLog = findLog('ordered');
  assert('下单日志包含采购单号', orderLog.remark && orderLog.remark.includes('PO'));
  assert('下单日志包含供应商名', orderLog.remark && orderLog.remark.includes('联想'));

  console.log('\n  10.3 每条日志都有操作人和时间');
  logsNormal.body.data.forEach(l => {
    assert(`id=${l.id} 操作人非空`, !!l.operator);
    assert(`id=${l.id} 时间非空`, !!l.created_at);
  });

  console.log('\n  10.4 不存在的申请日志查询');
  const logsBad = await request('GET', '/api/procurement/99999/logs');
  assert('返回 404', logsBad.status === 404);

  console.log('\n  10.5 超预算流程日志');
  const logsBig = await request('GET', `/api/procurement/${reqIdBig}/logs`);
  const l1Log = logsBig.body.data.find(l => l.new_status === 'pending_l2');
  assert('存在 pending_l1 → pending_l2 转换日志', !!l1Log);
  assert('L1 日志说明超预算', l1Log.remark && l1Log.remark.includes('超过阈值'));
  const l2Log = logsBig.body.data.find(l => l.new_status === 'approved');
  assert('存在 pending_l2 → approved 转换日志', !!l2Log);

  console.log('\n  10.6 驳回流程日志');
  const logsRej = await request('GET', `/api/procurement/${r2b.body.data.id}/logs`);
  const rejL = logsRej.body.data.find(l => l.new_status === 'rejected');
  assert('驳回日志存在', !!rejL);
  assert('驳回日志 remark 包含具体原因', rejL.remark && rejL.remark.includes('现有存储仍可使用'));

  // ============== 统计 pending 兼容路径 ==============
  console.log('\n【11】兼容路径 /stats/pending');
  const stPending = await request('GET', '/api/procurement/stats/pending');
  assert('兼容路径返回 200', stPending.status === 200);
  assert('同样包含统计数据', stPending.body.data && stPending.body.data.budget_threshold !== undefined);

  // ============== 供应商删除拦截（有关联订单不能删） ==============
  console.log('\n【12】供应商删除测试');

  console.log('\n  12.1 有关联采购单的供应商不能删除');
  const delBad = await request('DELETE', `/api/suppliers/${sup1.id}`);
  assert('有关联单删除返回 400', delBad.status === 400, `got ${delBad.status}`);

  console.log('\n  12.2 创建临时供应商并删除（无关联）');
  const sTmp = await request('POST', '/api/suppliers/', {
    name: '临时供应商X', contact_person: 'X', phone: '000', main_category: '其他'
  });
  const delOk = await request('DELETE', `/api/suppliers/${sTmp.body.data.id}`);
  assert('无关联单删除返回 200', delOk.status === 200);

  // ============== 测试结果 ==============
  console.log('\n' + '='.repeat(60));
  console.log('测试结果汇总');
  console.log('='.repeat(60));
  console.log(`通过: ${passed}`);
  console.log(`失败: ${failed}`);
  console.log(`总计: ${passed + failed}`);

  if (failed > 0) {
    console.log('\n失败详情:');
    failures.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
    process.exit(1);
  } else {
    console.log('\n🎉 所有测试通过！');
    process.exit(0);
  }
}

run().catch(err => {
  console.error('测试运行异常:', err.message);
  process.exit(2);
});
