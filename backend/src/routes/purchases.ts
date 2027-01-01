import { Router } from 'express';
import { purchaseController } from '../controllers/purchaseController.js';
import { requireAnyPermission, requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  createPurchaseSchema,
  createSupplierSchema,
  idParamSchema,
  purchaseReturnSchema,
  supplierAdjustmentSchema,
  supplierPaymentSchema,
  supplierQuerySchema,
  updateSupplierSchema,
} from '../validators/purchaseValidator.js';

export const purchasesRouter = Router();

purchasesRouter.use(requireAuth);
// Confidential management financial records: never accessible to SALES
purchasesRouter.use(requireRole('SUPER_ADMIN', 'ADMIN'));

// Suppliers
purchasesRouter.get(
  '/suppliers',
  requireAnyPermission(
    'VIEW_SUPPLIERS',
    'MANAGE_SUPPLIERS',
    'MANAGE_PURCHASES',
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'PAY_SUPPLIER'
  ),
  validateQuery(supplierQuerySchema),
  purchaseController.listSuppliers
);
purchasesRouter.get(
  '/suppliers/:id',
  requireAnyPermission(
    'VIEW_SUPPLIERS',
    'MANAGE_SUPPLIERS',
    'MANAGE_PURCHASES',
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'PAY_SUPPLIER'
  ),
  validateParams(idParamSchema),
  purchaseController.getSupplier
);
purchasesRouter.post(
  '/suppliers',
  requireAnyPermission('MANAGE_SUPPLIERS', 'MANAGE_PURCHASES'),
  validateBody(createSupplierSchema),
  purchaseController.createSupplier
);
purchasesRouter.patch(
  '/suppliers/:id',
  requireAnyPermission('MANAGE_SUPPLIERS', 'MANAGE_PURCHASES'),
  validateParams(idParamSchema),
  validateBody(updateSupplierSchema),
  purchaseController.updateSupplier
);
purchasesRouter.get(
  '/suppliers/:id/ledger',
  requireAnyPermission('VIEW_SUPPLIER_LEDGER', 'VIEW_SUPPLIERS', 'MANAGE_SUPPLIERS', 'MANAGE_PURCHASES'),
  validateParams(idParamSchema),
  validateQuery(supplierQuerySchema),
  purchaseController.getSupplierLedger
);
purchasesRouter.post(
  '/suppliers/:id/adjustments',
  requireAnyPermission('SUPPLIER_LEDGER_ADJUSTMENT', 'MANAGE_SUPPLIERS', 'MANAGE_PURCHASES'),
  validateParams(idParamSchema),
  validateBody(supplierAdjustmentSchema),
  purchaseController.addSupplierAdjustment
);

// Purchases
purchasesRouter.get(
  '/',
  requireAnyPermission(
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'MANAGE_PURCHASES',
    'PAY_SUPPLIER',
    'CREATE_PURCHASE_RETURN'
  ),
  validateQuery(supplierQuerySchema),
  purchaseController.listPurchases
);
purchasesRouter.get(
  '/outstanding',
  requireAnyPermission(
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'MANAGE_PURCHASES',
    'PAY_SUPPLIER',
    'CREATE_PURCHASE_RETURN'
  ),
  validateQuery(supplierQuerySchema),
  purchaseController.listOutstandingPurchases
);
purchasesRouter.get(
  '/payments',
  requireAnyPermission('PAY_SUPPLIER', 'VIEW_PURCHASES', 'MANAGE_PURCHASES', 'VIEW_SUPPLIER_LEDGER'),
  validateQuery(supplierQuerySchema),
  purchaseController.listSupplierPayments
);
purchasesRouter.post(
  '/payments',
  requireAnyPermission('PAY_SUPPLIER', 'MANAGE_PURCHASES'),
  validateBody(supplierPaymentSchema),
  purchaseController.recordSupplierPayment
);
purchasesRouter.get(
  '/returns',
  requireAnyPermission('CREATE_PURCHASE_RETURN', 'VIEW_PURCHASES', 'MANAGE_PURCHASES'),
  validateQuery(supplierQuerySchema),
  purchaseController.listPurchaseReturns
);
purchasesRouter.post(
  '/returns',
  requireAnyPermission('CREATE_PURCHASE_RETURN', 'MANAGE_PURCHASES'),
  validateBody(purchaseReturnSchema),
  purchaseController.postPurchaseReturn
);
purchasesRouter.get(
  '/:id',
  requireAnyPermission(
    'VIEW_PURCHASES',
    'CREATE_PURCHASE',
    'MANAGE_PURCHASES',
    'PAY_SUPPLIER',
    'CREATE_PURCHASE_RETURN'
  ),
  validateParams(idParamSchema),
  purchaseController.getPurchase
);
purchasesRouter.post(
  '/',
  requireAnyPermission('CREATE_PURCHASE', 'MANAGE_PURCHASES'),
  validateBody(createPurchaseSchema),
  purchaseController.createPurchase
);
