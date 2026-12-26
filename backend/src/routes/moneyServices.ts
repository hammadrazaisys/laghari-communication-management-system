import { Router } from 'express';
import { moneyServiceController } from '../controllers/moneyServiceController.js';
import { easyLoadAdminController } from '../controllers/easyLoadAdminController.js';
import {
  createEasyLoadPackageSchema,
  createEasyLoadReversalRequestSchema,
  createEasyLoadVendorSchema,
  easyLoadQuerySchema,
  postEasyLoadVendorPaymentSchema,
  postEasyLoadVendorPurchaseSchema,
  postEasyLoadVendorReturnSchema,
  reverseEasyLoadSchema,
  reviewEasyLoadReversalRequestSchema,
  updateEasyLoadNetworkSchema,
  updateEasyLoadPackageSchema,
  updateEasyLoadVendorSchema,
} from '../validators/easyLoadAdminValidator.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  aiExtractReceiptSchema,
  createDraftSchema,
  createEasyLoadNetworkSchema,
  createFeeRuleSchema,
  createMoneyServiceReversalRequestSchema,
  createProviderSchema,
  idParamSchema,
  moneyServiceQuerySchema,
  postEasyLoadSchema,
  postMoneyServiceSchema,
  reverseMoneyServiceSchema,
  reviewMoneyServiceReversalRequestSchema,
  updateFeeRuleSchema,
} from '../validators/moneyServiceValidator.js';

export const moneyServiceRouter = Router();

moneyServiceRouter.use(requireAuth);

// Providers & Fee Rules
moneyServiceRouter.get('/providers', moneyServiceController.listProviders);
moneyServiceRouter.post('/providers', validateBody(createProviderSchema), moneyServiceController.createProvider);
moneyServiceRouter.get('/fee-rules', validateQuery(moneyServiceQuerySchema), moneyServiceController.listFeeRules);
moneyServiceRouter.get('/fee-rules/:id', validateParams(idParamSchema), moneyServiceController.getFeeRule);
moneyServiceRouter.post('/fee-rules', validateBody(createFeeRuleSchema), moneyServiceController.createFeeRule);
moneyServiceRouter.patch('/fee-rules/:id', validateParams(idParamSchema), validateBody(updateFeeRuleSchema), moneyServiceController.updateFeeRule);

// Drafts, Transactions & Reversals
moneyServiceRouter.post('/drafts', validateBody(createDraftSchema), moneyServiceController.createDraft);
moneyServiceRouter.get('/transactions', validateQuery(moneyServiceQuerySchema), moneyServiceController.listTransactions);
moneyServiceRouter.get('/transactions/:id', validateParams(idParamSchema), moneyServiceController.getTransaction);
moneyServiceRouter.post('/transactions', validateBody(postMoneyServiceSchema), moneyServiceController.postTransaction);
moneyServiceRouter.post('/reversals', validateBody(reverseMoneyServiceSchema), moneyServiceController.reverseTransaction);
moneyServiceRouter.get('/reversal-requests', validateQuery(moneyServiceQuerySchema), moneyServiceController.listReversalRequests);
moneyServiceRouter.post('/reversal-requests', validateBody(createMoneyServiceReversalRequestSchema), moneyServiceController.createReversalRequest);
moneyServiceRouter.post('/reversal-requests/:id/approve', validateParams(idParamSchema), validateBody(reviewMoneyServiceReversalRequestSchema), moneyServiceController.approveReversalRequest);
moneyServiceRouter.post('/reversal-requests/:id/reject', validateParams(idParamSchema), validateBody(reviewMoneyServiceReversalRequestSchema), moneyServiceController.rejectReversalRequest);

// Easy Load
moneyServiceRouter.get('/easyload/networks', moneyServiceController.listEasyLoadNetworks);
moneyServiceRouter.post('/easyload/networks', validateBody(createEasyLoadNetworkSchema), moneyServiceController.createEasyLoadNetwork);
moneyServiceRouter.patch('/easyload/networks/:id', validateParams(idParamSchema), validateBody(updateEasyLoadNetworkSchema), easyLoadAdminController.updateNetwork);
moneyServiceRouter.get('/easyload/transactions', validateQuery(easyLoadQuerySchema), easyLoadAdminController.listTransactions);
moneyServiceRouter.post('/easyload/transactions', validateBody(postEasyLoadSchema), moneyServiceController.postEasyLoad);
moneyServiceRouter.post('/easyload/reversals', validateBody(reverseEasyLoadSchema), easyLoadAdminController.reverseEasyLoad);
moneyServiceRouter.get('/easyload/reversal-requests', validateQuery(easyLoadQuerySchema), easyLoadAdminController.listReversalRequests);
moneyServiceRouter.post('/easyload/reversal-requests', validateBody(createEasyLoadReversalRequestSchema), easyLoadAdminController.createReversalRequest);
moneyServiceRouter.post('/easyload/reversal-requests/:id/approve', validateParams(idParamSchema), validateBody(reviewEasyLoadReversalRequestSchema), easyLoadAdminController.approveReversalRequest);
moneyServiceRouter.post('/easyload/reversal-requests/:id/reject', validateParams(idParamSchema), validateBody(reviewEasyLoadReversalRequestSchema), easyLoadAdminController.rejectReversalRequest);
moneyServiceRouter.get('/easyload/vendors', validateQuery(easyLoadQuerySchema), easyLoadAdminController.listVendors);
moneyServiceRouter.post('/easyload/vendors', validateBody(createEasyLoadVendorSchema), easyLoadAdminController.createVendor);
moneyServiceRouter.patch('/easyload/vendors/:id', validateParams(idParamSchema), validateBody(updateEasyLoadVendorSchema), easyLoadAdminController.updateVendor);
moneyServiceRouter.get('/easyload/vendors/:id/ledger', validateParams(idParamSchema), validateQuery(easyLoadQuerySchema), easyLoadAdminController.getVendorLedger);
moneyServiceRouter.post('/easyload/vendors/:id/payments', validateParams(idParamSchema), validateBody(postEasyLoadVendorPaymentSchema), easyLoadAdminController.postVendorPayment);
moneyServiceRouter.post('/easyload/vendors/:id/returns', validateParams(idParamSchema), validateBody(postEasyLoadVendorReturnSchema), easyLoadAdminController.postVendorReturn);
moneyServiceRouter.get('/easyload/packages', validateQuery(easyLoadQuerySchema), easyLoadAdminController.listPackages);
moneyServiceRouter.post('/easyload/packages', validateBody(createEasyLoadPackageSchema), easyLoadAdminController.createPackage);
moneyServiceRouter.patch('/easyload/packages/:id', validateParams(idParamSchema), validateBody(updateEasyLoadPackageSchema), easyLoadAdminController.updatePackage);
moneyServiceRouter.get('/easyload/purchases', validateQuery(easyLoadQuerySchema), easyLoadAdminController.listPurchases);
moneyServiceRouter.post('/easyload/purchases', validateBody(postEasyLoadVendorPurchaseSchema), easyLoadAdminController.postPurchase);

// AI Receipt Scanner
moneyServiceRouter.post('/ai/extract', validateBody(aiExtractReceiptSchema), moneyServiceController.extractReceipt);
moneyServiceRouter.post('/easyload/ai/extract', validateBody(aiExtractReceiptSchema), moneyServiceController.extractEasyLoadReceipt);
moneyServiceRouter.get('/ai/usage', validateQuery(moneyServiceQuerySchema), moneyServiceController.getAIUsageSummary);
