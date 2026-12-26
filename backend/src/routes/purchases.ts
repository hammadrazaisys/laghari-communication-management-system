import { Router } from 'express';
import { purchaseController } from '../controllers/purchaseController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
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

// Suppliers
purchasesRouter.get('/suppliers', validateQuery(supplierQuerySchema), purchaseController.listSuppliers);
purchasesRouter.get('/suppliers/:id', validateParams(idParamSchema), purchaseController.getSupplier);
purchasesRouter.post('/suppliers', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createSupplierSchema), purchaseController.createSupplier);
purchasesRouter.patch('/suppliers/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateSupplierSchema), purchaseController.updateSupplier);
purchasesRouter.get('/suppliers/:id/ledger', validateParams(idParamSchema), validateQuery(supplierQuerySchema), purchaseController.getSupplierLedger);
purchasesRouter.post('/suppliers/:id/adjustments', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(supplierAdjustmentSchema), purchaseController.addSupplierAdjustment);

// Purchases
purchasesRouter.get('/', validateQuery(supplierQuerySchema), purchaseController.listPurchases);
purchasesRouter.get('/outstanding', validateQuery(supplierQuerySchema), purchaseController.listOutstandingPurchases);
purchasesRouter.get('/payments', validateQuery(supplierQuerySchema), purchaseController.listSupplierPayments);
purchasesRouter.post('/payments', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(supplierPaymentSchema), purchaseController.recordSupplierPayment);
purchasesRouter.get('/returns', validateQuery(supplierQuerySchema), purchaseController.listPurchaseReturns);
purchasesRouter.post('/returns', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(purchaseReturnSchema), purchaseController.postPurchaseReturn);
purchasesRouter.get('/:id', validateParams(idParamSchema), purchaseController.getPurchase);
purchasesRouter.post('/', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createPurchaseSchema), purchaseController.createPurchase);
