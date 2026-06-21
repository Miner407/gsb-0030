const express = require('express');
const { body, param, query } = require('express-validator');
const ctrl = require('../controllers/procurement');
const { validate, VALID_STATUSES } = ctrl;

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
  '/:id/approve',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    validate
  ],
  ctrl.approveRequest
);

router.put(
  '/:id/reject',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    body('rejection_reason').optional().trim(),
    validate
  ],
  ctrl.rejectRequest
);

router.put(
  '/:id/order',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    validate
  ],
  ctrl.markOrdered
);

router.put(
  '/:id/receive',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('operator').trim().notEmpty().withMessage('操作人不能为空'),
    validate
  ],
  ctrl.markReceived
);

router.get(
  '/',
  [
    query('status').optional().isIn(VALID_STATUSES).withMessage(`状态允许值：${VALID_STATUSES.join(', ')}`),
    query('budget_min').optional().isFloat({ min: 0 }).withMessage('budget_min 必须为非负数字'),
    query('budget_max').optional().isFloat({ min: 0 }).withMessage('budget_max 必须为非负数字'),
    validate
  ],
  ctrl.listRequests
);

router.get(
  '/stats/pending',
  ctrl.getPendingStats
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
