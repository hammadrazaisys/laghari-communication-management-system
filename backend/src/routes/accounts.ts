import { Router } from 'express';
import { accountController } from '../controllers/accountController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  accountQuerySchema,
  createAccountSchema,
  createTransferSchema,
  idParamSchema,
  reverseTransferSchema,
  updateAccountSchema,
} from '../validators/accountValidator.js';

export const accountsRouter = Router();

accountsRouter.use(requireAuth);

accountsRouter.get('/custody', validateQuery(accountQuerySchema), accountController.getCashCustodySummary);
accountsRouter.get('/transfers', validateQuery(accountQuerySchema), accountController.listTransfers);
accountsRouter.post('/transfers', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createTransferSchema), accountController.executeTransfer);
accountsRouter.post('/transfers/:id/reverse', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(reverseTransferSchema), accountController.reverseTransfer);

accountsRouter.get('/', validateQuery(accountQuerySchema), accountController.listAccounts);
accountsRouter.get('/:id', validateParams(idParamSchema), accountController.getAccount);
accountsRouter.get('/:id/ledger', validateParams(idParamSchema), accountController.getAccountLedger);
accountsRouter.post('/', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createAccountSchema), accountController.createAccount);
accountsRouter.patch('/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateAccountSchema), accountController.updateAccount);
