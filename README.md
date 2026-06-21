# 采购申请与到货验收系统 v2.0

基于 Node.js + Express + SQLite (sql.js) 实现的完整采购管理系统。支持从采购申请提交、多级审批、供应商管理、采购单生成、物流跟踪到到货验收的全流程。

---

## 目录

- [快速启动](#快速启动)
- [功能总览](#功能总览)
- [配置说明](#配置说明)
- [接口列表](#接口列表)
  - [采购申请](#采购申请)
  - [供应商管理](#供应商管理)
  - [采购单管理](#采购单管理)
- [数据字段](#数据字段)
  - [采购申请表 (procurement_requests)](#采购申请表-procurement_requests)
  - [供应商表 (suppliers)](#供应商表-suppliers)
  - [采购单表 (purchase_orders)](#采购单表-purchase_orders)
  - [状态日志表 (status_logs)](#状态日志表-status_logs)
- [状态流转规则](#状态流转规则)
  - [采购申请状态](#采购申请状态)
  - [物流状态](#物流状态)
- [测试命令](#测试命令)
- [项目结构](#项目结构)

---

## 快速启动

### 1. 安装依赖

```bash
npm install
```

### 2. 启动服务

```bash
npm start
```

服务默认运行在 **http://localhost:3200**

启动成功后会显示三个 API 基础路径：
- 采购申请: `http://localhost:3200/api/procurement`
- 供应商管理: `http://localhost:3200/api/suppliers`
- 采购单管理: `http://localhost:3200/api/purchase-orders`

### 3. 运行测试

```bash
# 新开一个终端，在服务运行时执行
npm test
```

测试覆盖：供应商创建与禁用、普通审批流程、超预算二级审批流程、驳回必填原因、生成采购单、物流状态更新、部分到货、超量验收拦截、组合筛选、统计汇总、状态日志查询。

> **注意**：测试前建议删除 `procurement.db` 以确保数据干净。首次启动会自动初始化数据库。

---

## 功能总览

| 模块 | 功能点 |
|------|--------|
| **采购申请** | 提交申请、合理性校验（单价/数量/日期）、一级审批、二级审批（超预算）、驳回（必填原因） |
| **供应商管理** | 创建、更新、启/禁用、删除（无关联才能删）、条件筛选、按名称搜索 |
| **采购单管理** | 生成采购单（必选供应商+预计到货日期）、PO 号自动生成、物流状态更新、到货验收（支持部分到货） |
| **查询筛选** | 按供应商/部门/状态/预算区间/期望到货日期/物流状态组合筛选 |
| **统计汇总** | 待一/二级审批金额、已下单未到货金额、按部门汇总、按供应商汇总、异常采购单统计 |
| **状态日志** | 全链路状态变更记录（操作人/时间/备注） |

---

## 配置说明

| 配置项 | 默认值 | 说明 |
|--------|--------|------|
| `PORT` | 3200 | 服务端口（环境变量可覆盖） |
| `BUDGET_THRESHOLD` | 50000 | 二级审批预算阈值（元），超过该值需二级审批 |
| `REASONABLE_UNIT_PRICE_MIN` | 0.01 | 最低合理单价（元） |
| `REASONABLE_QUANTITY_MAX` | 100000 | 单笔申请最大数量限制 |

> 阈值常量定义在 [db/init.js](file:///e:/solo/项目/gsb-0030/db/init.js) 与 [controllers/procurement.js](file:///e:/solo/项目/gsb-0030/controllers/procurement.js) 中。

---

## 接口列表

### 采购申请

| 方法 | 路径 | 说明 | 请求体/参数 |
|------|------|------|------------|
| POST | `/api/procurement/` | 提交采购申请 | **Body**: `item`(物品名), `quantity`(正整数), `budget`(正数), `purpose`(用途), `expected_date`(ISO8601), `department`(部门), `applicant`(申请人) |
| PUT | `/api/procurement/:id/approve-l1` | 一级审批 | **Body**: `operator`(操作人) |
| PUT | `/api/procurement/:id/approve-l2` | 二级审批 | **Body**: `operator`(操作人) |
| PUT | `/api/procurement/:id/reject` | 驳回申请 | **Body**: `operator`(操作人), `rejection_reason`(驳回原因，必填) |
| PUT | `/api/procurement/:id/order` | 标记已下单+生成采购单 | **Body**: `operator`, `supplier_id`(必填), `expected_arrival_date`(必填，ISO8601) |
| GET | `/api/procurement/` | 列表（支持组合筛选） | **Query**: `department`, `status`, `budget_min`, `budget_max`, `expected_date_from`, `expected_date_to`, `supplier_id`, `supplier_name`, `logistics_status` |
| GET | `/api/procurement/stats` | 全量统计汇总 | - |
| GET | `/api/procurement/stats/pending` | 统计（兼容旧路径） | - |
| GET | `/api/procurement/:id` | 单个申请详情 | - |
| GET | `/api/procurement/:id/logs` | 状态变更日志 | - |

### 供应商管理

| 方法 | 路径 | 说明 | 请求体/参数 |
|------|------|------|------------|
| POST | `/api/suppliers/` | 创建供应商 | **Body**: `name`(唯一), `contact_person`(联系人), `phone`(电话), `main_category`(主营品类), `rating`(1-5，默认3) |
| GET | `/api/suppliers/` | 供应商列表 | **Query**: `enabled`(true/false/1/0), `main_category`, `name`(模糊搜索) |
| GET | `/api/suppliers/:id` | 单个供应商详情 | - |
| PUT | `/api/suppliers/:id` | 更新供应商信息 | **Body**: 同创建字段，均可选 |
| PUT | `/api/suppliers/:id/enabled` | 启用/禁用 | **Body**: `enabled`(布尔值) |
| DELETE | `/api/suppliers/:id` | 删除供应商（无关联采购单） | - |

### 采购单管理

| 方法 | 路径 | 说明 | 请求体/参数 |
|------|------|------|------------|
| POST | `/api/purchase-orders/` | 创建采购单 | **Body**: `request_id`, `supplier_id`, `expected_arrival_date`, `operator`(可选) |
| GET | `/api/purchase-orders/` | 采购单列表 | **Query**: `supplier_id`, `request_id`, `logistics_status`, `order_date_from`, `order_date_to`, `expected_arrival_from`, `expected_arrival_to` |
| GET | `/api/purchase-orders/:id` | 采购单详情（含关联信息） | - |
| PUT | `/api/purchase-orders/:id` | 更新预计到货日期/供应商 | **Body**: `expected_arrival_date`, `supplier_id` |
| PUT | `/api/purchase-orders/:id/logistics` | 更新物流状态 | **Body**: `logistics_status`(枚举), `operator`, `remark` |
| PUT | `/api/purchase-orders/:id/accept` | 到货验收（可分批次） | **Body**: `actual_quantity`(本次到货量), `inspector`(验收人), `inspection_remark`(验收备注) |

---

## 数据字段

### 采购申请表 (procurement_requests)

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | INTEGER PK | 自增主键 |
| `item` | TEXT NOT NULL | 物品名称 |
| `quantity` | INTEGER NOT NULL | 申请数量（>0） |
| `budget` | REAL NOT NULL | 总预算（>0） |
| `purpose` | TEXT NOT NULL | 用途说明 |
| `expected_date` | TEXT NOT NULL | 期望到货日期 |
| `department` | TEXT NOT NULL | 申请部门 |
| `applicant` | TEXT NOT NULL | 申请人 |
| `status` | TEXT NOT NULL | 申请状态（见状态流转） |
| `rejection_reason` | TEXT | 驳回原因 |
| `received_quantity` | INTEGER DEFAULT 0 | 已验收数量（累计） |
| `unit_price` | REAL | 自动计算：budget / quantity |
| `created_at` / `updated_at` | TEXT | 时间戳 |

### 供应商表 (suppliers)

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | INTEGER PK | 自增主键 |
| `name` | TEXT UNIQUE NOT NULL | 供应商名称（唯一） |
| `contact_person` | TEXT NOT NULL | 联系人 |
| `phone` | TEXT NOT NULL | 联系电话 |
| `main_category` | TEXT NOT NULL | 主营品类 |
| `rating` | INTEGER DEFAULT 3 | 评级（1-5） |
| `enabled` | INTEGER DEFAULT 1 | 启用状态（1启用/0禁用） |
| `created_at` / `updated_at` | TEXT | 时间戳 |

### 采购单表 (purchase_orders)

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | INTEGER PK | 自增主键 |
| `po_number` | TEXT UNIQUE NOT NULL | 采购单号（PO+日期+随机） |
| `request_id` | INTEGER FK | 关联采购申请 |
| `supplier_id` | INTEGER FK | 关联供应商 |
| `order_date` | TEXT NOT NULL | 下单日期 |
| `expected_arrival_date` | TEXT NOT NULL | 预计到货日期 |
| `logistics_status` | TEXT DEFAULT 'pending_shipment' | 物流状态（见物流状态） |
| `actual_quantity` | INTEGER DEFAULT 0 | 实际到货累计数量 |
| `inspector` | TEXT | 验收人 |
| `inspection_remark` | TEXT | 验收备注 |
| `inspection_date` | TEXT | 验收日期 |
| `created_at` / `updated_at` | TEXT | 时间戳 |

### 状态日志表 (status_logs)

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | INTEGER PK | 自增主键 |
| `request_id` | INTEGER FK | 关联采购申请 |
| `old_status` | TEXT | 变更前状态（首次为 null） |
| `new_status` | TEXT NOT NULL | 变更后状态 |
| `operator` | TEXT NOT NULL | 操作人 |
| `remark` | TEXT | 变更备注（含驳回原因、物流备注等） |
| `created_at` | TEXT | 时间戳 |

---

## 状态流转规则

### 采购申请状态

```
提交申请
    ↓
pending_l1（待一级审批）
    │
    ├─(一级审批通过, 预算 ≤ 50000)→ approved（审批完成，可下单）───→ ordered（已下单）
    │                                                               │
    ├─(一级审批通过, 预算 > 50000)→ pending_l2（待二级审批）        │
    │       │                         │                             ├─(部分到货)→ partial_received
    │       │                         └─(二级审批通过)→ approved ────┤        │
    │       │                                                       │        │
    │       └─(驳回)→ rejected                                      │        └─(全部到货)→ received
    │                                                               │
    └─(驳回)→ rejected                                        (物流异常不改变申请状态)
```

**状态枚举值**：
`pending_l1`, `pending_l2`, `approved_l1`, `approved`, `rejected`, `ordered`, `partial_received`, `received`, `cancelled`

**关键规则**：
- 预算超过 `50000` 元必须走二级审批
- 驳回必须填写原因，且原因会记录到状态日志
- 只有 `approved` 状态可以生成采购单
- 生成采购单时必须选择供应商并指定预计到货日期
- 部分到货时状态变为 `partial_received`，保持待验收数量
- 累计验收数量等于申请数量时状态变为 `received`

### 物流状态

**枚举值**：`pending_shipment`（待发货）、`in_transit`（运输中）、`partial_arrival`（部分到货）、`arrived`（已到货）、`abnormal`（异常）

**流转触发**：
- 生成采购单 → 自动设为 `pending_shipment`
- 手动调用 `/logistics` 接口可任意切换（如设置 `abnormal` 记录异常）
- 调用 `/accept` 验收时，根据到货情况自动更新为 `partial_arrival` 或 `arrived`

---

## 测试命令

所有测试均在 [test.js](file:///e:/solo/项目/gsb-0030/test.js) 中，覆盖 **12 大场景 + 100+ 断言**：

```bash
# 终端 1：启动服务
npm start

# 终端 2：运行测试（服务必须已启动）
npm test
```

**测试场景清单**：

| # | 场景 | 关键断言 |
|---|------|---------|
| 1 | 供应商管理 | 创建、唯一性校验、字段校验、列表筛选、详情、更新、启用/禁用、删除限制 |
| 2 | 普通审批流程 | 合理性校验（日期/单价/数量/必填）、一级审批直接通过（预算≤50000） |
| 3 | 超预算二级审批 | 一级→pending_l2，二级→approved，错级别审批拦截 |
| 4 | 驳回必填原因 | 空/空白原因拦截、成功驳回、日志记录原因、已驳回不能审批 |
| 5 | 生成采购单 | 未审批/缺供应商/缺日期/不存在/禁用供应商拦截、成功生成PO号 |
| 6 | 物流状态更新 | 枚举校验、运输中、异常、修复、日志记录 |
| 7 | 到货验收 | 必填校验、超量拦截、部分到货(→partial_received)、剩余验收(→received)、全部到货后拦截 |
| 8 | 组合筛选 | 部门/状态/预算/日期/供应商ID/供应商名/物流状态/多条件组合 |
| 9 | 统计汇总 | 待L1/L2金额、已下单未到货、异常单、按部门、按供应商、总体 |
| 10 | 状态日志查询 | 完整审批链、驳回原因记录、操作人/时间完整性 |
| 11 | 兼容路径 | `/stats/pending` 正常返回 |
| 12 | 供应商删除 | 有关联单拦截、无关联单成功删除 |

测试通过后会打印：
```
通过: XX
失败: 0
🎉 所有测试通过！
```

如有失败会打印每条失败的具体断言信息。

---

## 项目结构

```
gsb-0030/
├── app.js                      # 入口文件，挂载路由
├── package.json                # 依赖 & 启动脚本
├── db/
│   └── init.js                 # 数据库初始化、表结构、工具函数、常量
├── controllers/
│   ├── procurement.js          # 采购申请控制器（审批/驳回/下单/筛选/统计）
│   ├── supplier.js             # 供应商管理控制器
│   └── purchaseOrder.js        # 采购单管理控制器（物流/验收）
├── routes/
│   ├── procurement.js          # 采购申请路由 + 参数校验
│   ├── supplier.js             # 供应商路由 + 参数校验
│   └── purchaseOrder.js        # 采购单路由 + 参数校验
├── test.js                     # 综合测试套件（100+断言）
├── README.md                   # 本文档
└── procurement.db              # SQLite 数据库文件（首次启动自动生成）
```

**核心文件引用**：
- 数据库层 [init.js](file:///e:/solo/项目/gsb-0030/db/init.js)
- 采购申请 [procurement.js](file:///e:/solo/项目/gsb-0030/controllers/procurement.js)
- 供应商管理 [supplier.js](file:///e:/solo/项目/gsb-0030/controllers/supplier.js)
- 采购单管理 [purchaseOrder.js](file:///e:/solo/项目/gsb-0030/controllers/purchaseOrder.js)
