const express = require('express');
const { body, param, query } = require('express-validator');
const ctrl = require('../controllers/procurement');
const { validate, VALID_STATUSES } = ctrl;
const { LOGISTICS_STATUSES } = require('../db/init');

const router = express.Router();

router.post(
  '/',
  [
    body('item').trim().notEmpty().withMessage('物品名称不能为空'),
    body('quantity').isInt({ min: 1 }).withMessage('数量必须为正整数'),
    body('budget').isFloat({ min: 0.01 }).withMessage('预算必须为正数'),
    body('purpose').trim().notEmpty().withMessage('用途不能为空'),
    body('expected_date').isISO8601().withMessage('期望到货日期格式无效，需为 ISO8601 格式'),
    body('department').trim().notEmpty().withMessage('部门不能为空'),
    body('applicant').trim().notEmpty().withMessage('申请人不能为空'),
    validate
  ],
  ctrl.createRequest
);

router.put(
  '/:id/approve-l1',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    validate
  ],
  ctrl.approveL1
);

router.put(
  '/:id/approve-l2',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    validate
  ],
  ctrl.approveL2
);

router.put(
  '/:id/reject',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    body('rejection_reason').trim().notEmpty().withMessage('驳回原因不能为空'),
    validate
  ],
  ctrl.rejectRequest
);

router.put(
  '/:id/order',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    body('supplier_id').isInt({ min: 1 }).withMessage('供应商ID必须为正整数'),
    body('expected_arrival_date').isISO8601().withMessage('预计到货日期格式无效，需为 ISO8601 格式'),
    validate
  ],
  ctrl.markOrdered
);

router.get(
  '/',
  [
    query('status').optional().isIn(VALID_STATUSES).withMessage(`状态允许值：${VALID_STATUSES.join(', ')}`),
    query('budget_min').optional().isFloat({ min: 0 }).withMessage('budget_min 必须为非负数字'),
    query('budget_max').optional().isFloat({ min: 0 }).withMessage('budget_max 必须为非负数字'),
    query('expected_date_from').optional().isISO8601().withMessage('expected_date_from 格式无效'),
    query('expected_date_to').optional().isISO8601().withMessage('expected_date_to 格式无效'),
    query('supplier_id').optional().isInt({ min: 1 }).withMessage('supplier_id 必须为正整数'),
    query('logistics_status').optional().isIn(LOGISTICS_STATUSES).withMessage(`物流状态允许值：${LOGISTICS_STATUSES.join(', ')}`),
    validate
  ],
  ctrl.listRequests
);

router.get(
  '/stats',
  ctrl.getStatistics
);

router.get(
  '/stats/pending',
  ctrl.getStatistics
);

router.get(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    validate
  ],
  ctrl.getRequest
);

router.get(
  '/:id/logs',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    validate
  ],
  ctrl.getStatusLogs
);

module.exports = router;
