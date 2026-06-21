const http = require('http');

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const options = {
      hostname: 'localhost',
      port: 3200,
      path: `/api/procurement${path}`,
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

async function run() {
  console.log('=== 1. 提交采购申请 ===');
  const r1 = await request('POST', '/', {
    item: '办公电脑', quantity: 5, budget: 25000,
    purpose: '研发部新员工配备', expected_date: '2026-07-15',
    department: '研发部', applicant: '张三'
  });
  console.log(`Status: ${r1.status}`, JSON.stringify(r1.body, null, 2));
  const id1 = r1.body.data.id;

  console.log('\n=== 2. 提交第二个采购申请 ===');
  const r2 = await request('POST', '/', {
    item: '投影仪', quantity: 2, budget: 8000,
    purpose: '会议室设备', expected_date: '2026-08-01',
    department: '行政部', applicant: '李四'
  });
  console.log(`Status: ${r2.status}`, JSON.stringify(r2.body, null, 2));
  const id2 = r2.body.data.id;

  console.log('\n=== 3. 验证提交（缺少必填字段）===');
  const r3 = await request('POST', '/', { item: '', quantity: -1 });
  console.log(`Status: ${r3.status}`, JSON.stringify(r3.body, null, 2));

  console.log('\n=== 4. 审批第一个申请 ===');
  const r4 = await request('PUT', `/${id1}/approve`, { operator: '管理员A' });
  console.log(`Status: ${r4.status}`, JSON.stringify(r4.body, null, 2));

  console.log('\n=== 5. 标记已下单 ===');
  const r5 = await request('PUT', `/${id1}/order`, { operator: '管理员A' });
  console.log(`Status: ${r5.status}`, JSON.stringify(r5.body, null, 2));

  console.log('\n=== 6. 到货验收 ===');
  const r6 = await request('PUT', `/${id1}/receive`, { operator: '管理员B' });
  console.log(`Status: ${r6.status}`, JSON.stringify(r6.body, null, 2));

  console.log('\n=== 7. 驳回第二个申请 ===');
  const r7 = await request('PUT', `/${id2}/reject`, { operator: '管理员A', rejection_reason: '预算超支' });
  console.log(`Status: ${r7.status}`, JSON.stringify(r7.body, null, 2));

  console.log('\n=== 8. 非法状态转换（对已驳回的申请审批）===');
  const r8 = await request('PUT', `/${id2}/approve`, { operator: '管理员A' });
  console.log(`Status: ${r8.status}`, JSON.stringify(r8.body, null, 2));

  console.log('\n=== 9. 查询所有申请 ===');
  const r9 = await request('GET', '/', null);
  console.log(`Status: ${r9.status}`, JSON.stringify(r9.body, null, 2));

  console.log('\n=== 10. 按部门筛选 ===');
  const r10 = await request('GET', `/?department=${encodeURIComponent('研发部')}`, null);
  console.log(`Status: ${r10.status}`, JSON.stringify(r10.body, null, 2));

  console.log('\n=== 11. 按状态筛选 ===');
  const r11 = await request('GET', '/?status=received', null);
  console.log(`Status: ${r11.status}`, JSON.stringify(r11.body, null, 2));

  console.log('\n=== 12. 按预算区间筛选 ===');
  const r12 = await request('GET', '/?budget_min=5000&budget_max=10000', null);
  console.log(`Status: ${r12.status}`, JSON.stringify(r12.body, null, 2));

  console.log('\n=== 13. 待审批金额统计 ===');
  const r13 = await request('GET', '/stats/pending', null);
  console.log(`Status: ${r13.status}`, JSON.stringify(r13.body, null, 2));

  console.log('\n=== 14. 查询状态变更日志 ===');
  const r14 = await request('GET', `/${id1}/logs`, null);
  console.log(`Status: ${r14.status}`, JSON.stringify(r14.body, null, 2));

  console.log('\n=== 15. 查询不存在的申请 ===');
  const r15 = await request('GET', '/9999', null);
  console.log(`Status: ${r15.status}`, JSON.stringify(r15.body, null, 2));

  console.log('\n=== 16. 验证审批（缺少operator）===');
  const r16 = await request('PUT', `/${id2}/approve`, {});
  console.log(`Status: ${r16.status}`, JSON.stringify(r16.body, null, 2));

  console.log('\n=== All tests completed ===');
}

run().catch(console.error);
