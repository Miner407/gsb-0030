const express = require('express');
const { body, param, query } = require('express-validator');
const ctrl = require('../controllers/supplier');
const { validate } = ctrl;

const router = express.Router();

router.post(
  '/',
  [
    body('name').trim().notEmpty().withMessage('供应商名称不能为空'),
    body('contact_person').trim().notEmpty().withMessage('联系人不能为空'),
    body('phone').trim().notEmpty().withMessage('联系电话不能为空'),
    body('main_category').trim().notEmpty().withMessage('主营品类不能为空'),
    body('rating').optional().isInt({ min: 1, max: 5 }).withMessage('评级必须为 1-5 的整数'),
    validate
  ],
  ctrl.createSupplier
);

router.get(
  '/',
  [
    query('enabled').optional().isIn(['true', 'false', '1', '0']).withMessage('enabled 必须为 true/false/1/0'),
    validate
  ],
  ctrl.listSuppliers
);

router.get(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    validate
  ],
  ctrl.getSupplier
);

router.put(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('name').optional().trim().notEmpty().withMessage('供应商名称不能为空'),
    body('contact_person').optional().trim().notEmpty().withMessage('联系人不能为空'),
    body('phone').optional().trim().notEmpty().withMessage('联系电话不能为空'),
    body('main_category').optional().trim().notEmpty().withMessage('主营品类不能为空'),
    body('rating').optional().isInt({ min: 1, max: 5 }).withMessage('评级必须为 1-5 的整数'),
    validate
  ],
  ctrl.updateSupplier
);

router.put(
  '/:id/enabled',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    body('enabled').isBoolean().withMessage('enabled 必须为布尔值'),
    validate
  ],
  ctrl.setSupplierEnabled
);

router.delete(
  '/:id',
  [
    param('id').isInt({ min: 1 }).withMessage('ID 必须为正整数'),
    validate
  ],
  ctrl.deleteSupplier
);

module.exports = router;
