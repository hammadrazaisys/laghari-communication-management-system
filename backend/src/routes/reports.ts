import { Router } from 'express';
import { reportController } from '../controllers/reportController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { reportQuerySchema } from '../validators/reportValidator.js';

export const reportRouter = Router();

reportRouter.use(requireAuth);

reportRouter.get('/center', validateQuery(reportQuerySchema), reportController.getCenter);
reportRouter.get('/dashboard', validateQuery(reportQuerySchema), reportController.getDashboard);
reportRouter.get('/profit-and-loss', validateQuery(reportQuerySchema), reportController.getProfitAndLoss);
reportRouter.get('/sales', validateQuery(reportQuerySchema), reportController.getSalesReport);
reportRouter.get('/inventory', validateQuery(reportQuerySchema), reportController.getInventoryReport);
reportRouter.get('/receivables-payables', validateQuery(reportQuerySchema), reportController.getReceivablesAndPayables);
reportRouter.get('/cash-flow', validateQuery(reportQuerySchema), reportController.getAccountAndCashFlowReport);
reportRouter.get('/audit-logs', validateQuery(reportQuerySchema), reportController.getAuditLogs);
