import { Router } from 'express';
import { reportController } from '../controllers/reportController.js';
import { requireAnyPermission, requireAuth, requireRole } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { reportQuerySchema } from '../validators/reportValidator.js';

export const reportRouter = Router();

reportRouter.use(requireAuth);

reportRouter.get(
  '/center',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission(
    'VIEW_REPORTS',
    'VIEW_SALES_REPORTS',
    'VIEW_INVENTORY_REPORTS',
    'VIEW_PURCHASE_REPORTS',
    'VIEW_MONEY_SERVICE_REPORTS',
    'VIEW_EXPENSE_REPORTS',
    'VIEW_ACCOUNT_REPORTS',
    'VIEW_SHIFT_REPORTS',
    'VIEW_PROFIT_REPORTS',
    'VIEW_COST_REPORTS',
    'VIEW_AUDIT_REPORTS',
    'AUDIT_LOGS'
  ),
  validateQuery(reportQuerySchema),
  reportController.getCenter
);
// Dashboard supports operator-scoped summary for SALES (mySalesTotal / mySalesCount only)
reportRouter.get(
  '/dashboard',
  requireRole('SUPER_ADMIN', 'ADMIN', 'SALES'),
  validateQuery(reportQuerySchema),
  reportController.getDashboard
);
reportRouter.get(
  '/profit-and-loss',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_REPORTS', 'VIEW_PROFIT_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getProfitAndLoss
);
reportRouter.get(
  '/sales',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_REPORTS', 'VIEW_SALES_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getSalesReport
);
reportRouter.get(
  '/inventory',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_REPORTS', 'VIEW_INVENTORY_REPORTS', 'VIEW_STOCK_VALUATION', 'VIEW_COST_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getInventoryReport
);
reportRouter.get(
  '/receivables-payables',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_REPORTS', 'VIEW_ACCOUNT_REPORTS', 'VIEW_SUPPLIER_LEDGER', 'VIEW_PURCHASE_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getReceivablesAndPayables
);
reportRouter.get(
  '/cash-flow',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_REPORTS', 'VIEW_ACCOUNT_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getAccountAndCashFlowReport
);
reportRouter.get(
  '/audit-logs',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('AUDIT_LOGS', 'VIEW_AUDIT_REPORTS', 'VIEW_REPORTS'),
  validateQuery(reportQuerySchema),
  reportController.getAuditLogs
);
