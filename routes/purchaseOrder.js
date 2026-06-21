const express = require('express');
const { body, param, query } = require('express-validator');
const ctrl = require('../controllers/purchaseOrder');
const { validate } = ctrl;
const { LOGISTICS_STATUSES } = require('../db/init');

const router = express.Router();

router.post(
  '/',
  [
    body('request_id').isInt({ min: 1 }).withMessage('采购申请ID必须为正整数'),
    body('supplier_id').isInt({ min: 1 }).withMessage('供应商ID必须为正整数'),
    body('expected_arrival_date').isISO8601().withMessage('预计到货日期格式无效，需为 ISO8601 格式'),
    body('operator').optional().trim(),
    validate
  ],
  ctrl.createPurchaseOrder
);

router.get(
  '/',
  [
    query('supplier_id').optional().isInt({ min: 1 }).withMessage('supplier_id 必须为正整数'),
    query('request_id').optional().isInt({ min: 1 }).withMessage('request_id 必须为正整数'),
    query('logistics_status').optional().isIn(LOGISTICS_STATUSES).withMessage(`物流状态允许值：${LOGISTICS_STATUSES.join(', ')}`),
    query('order_date_from').optional().isISO8601().withMessage('order_date_from 格式无效'),
    query('order_date_to').optional().isISO8601().withMessage('order_date_to 格式无效'),
    query('expected_arrival_from').optional().isISO8601().withMessage('expected_arrival_from 格式无效'),
    query('expected_arrival_to').optional().isISO8601().withMessage('expected_arrival_to 格式无效'),
    validate
  ],
  ctrl.listPurchaseOrders
);

router.get(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    validate
  ],
  ctrl.getPurchaseOrder
);

router.put(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('expected_arrival_date').optional().isISO8601().withMessage('预计到货日期格式无效'),
    body('supplier_id').optional().isInt({ min: 1 }).withMessage('供应商ID必须为正整数'),
    validate
  ],
  ctrl.updatePurchaseOrder
);

router.put(
  '/:id/logistics',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('logistics_status').isIn(LOGISTICS_STATUSES).withMessage(`物流状态允许值：${LOGISTICS_STATUSES.join(', ')}`),
    body('operator').optional().trim(),
    body('remark').optional().trim(),
    validate
  ],
  ctrl.updateLogisticsStatus
);

router.put(
  '/:id/accept',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('actual_quantity').isInt({ min: 1 }).withMessage('实际到货数量必须为正整数'),
    body('inspector').trim().notEmpty().withMessage('验收人不能为空'),
    body('inspection_remark').optional().trim(),
    validate
  ],
  ctrl.acceptArrival
);

module.exports = router;
