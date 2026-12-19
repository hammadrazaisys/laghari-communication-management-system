import { Router } from 'express';
import { salesController } from '../controllers/salesController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  collectCustomerPaymentSchema,
  createCustomerSchema,
  createSaleReturnSchema,
  createSaleSchema,
  idParamSchema,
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

// Sales & Returns
salesRouter.get('/returns', validateQuery(salesQuerySchema), salesController.listSaleReturns);
salesRouter.post('/returns', validateBody(createSaleReturnSchema), salesController.postSaleReturn);
salesRouter.get('/', validateQuery(salesQuerySchema), salesController.listSales);
salesRouter.get('/:id', validateParams(idParamSchema), salesController.getSale);
salesRouter.post('/', validateBody(createSaleSchema), salesController.postSale);
