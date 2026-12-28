import { Router } from 'express';
import { salesController } from '../controllers/salesController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  collectCustomerPaymentSchema,
  createCustomerSchema,
  createSaleReturnSchema,
  createSaleSchema,
  createSaleVoidRequestSchema,
  idParamSchema,
  reviewSaleVoidRequestSchema,
  salesQuerySchema,
  startShiftSchema,
  updateCustomerSchema,
} from '../validators/salesValidator.js';

export const salesRouter = Router();

salesRouter.use(requireAuth);

// Customers
salesRouter.get('/customers', validateQuery(salesQuerySchema), salesController.listCustomers);
salesRouter.get('/customers/:id', validateParams(idParamSchema), salesController.getCustomer);
salesRouter.post('/customers', validateBody(createCustomerSchema), salesController.createCustomer);
salesRouter.patch('/customers/:id', validateParams(idParamSchema), validateBody(updateCustomerSchema), salesController.updateCustomer);
salesRouter.get('/customers/:id/ledger', validateParams(idParamSchema), validateQuery(salesQuerySchema), salesController.getCustomerLedger);
salesRouter.post('/customers/collect', validateBody(collectCustomerPaymentSchema), salesController.collectCustomerPayment);

// Shifts
salesRouter.get('/shifts/active', validateQuery(salesQuerySchema), salesController.getActiveShift);
salesRouter.post('/shifts/start', validateBody(startShiftSchema), salesController.startShift);

// Sales, Returns & Void Approval Requests
salesRouter.get('/returns', validateQuery(salesQuerySchema), salesController.listSaleReturns);
salesRouter.post('/returns', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createSaleReturnSchema), salesController.postSaleReturn);
salesRouter.get('/void-requests', validateQuery(salesQuerySchema), salesController.listVoidRequests);
salesRouter.post('/void-requests', validateBody(createSaleVoidRequestSchema), salesController.createVoidRequest);
salesRouter.post('/void-requests/:id/approve', validateParams(idParamSchema), validateBody(reviewSaleVoidRequestSchema), salesController.approveVoidRequest);
salesRouter.post('/void-requests/:id/reject', validateParams(idParamSchema), validateBody(reviewSaleVoidRequestSchema), salesController.rejectVoidRequest);
salesRouter.get('/', validateQuery(salesQuerySchema), salesController.listSales);
salesRouter.get('/:id', validateParams(idParamSchema), salesController.getSale);
salesRouter.post('/', validateBody(createSaleSchema), salesController.postSale);
