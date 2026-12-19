import { Router } from 'express';
import { phase7Controller } from '../controllers/phase7Controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  cashCountSchema,
  closeShiftSchema,
  createHandoverSchema,
  decideHandoverSchema,
  decideSettlementSchema,
  idParamSchema,
  submitSettlementSchema,
} from '../validators/phase7Validator.js';

export const shiftRouter = Router();

shiftRouter.use(requireAuth);

shiftRouter.get('/', phase7Controller.listShifts);
shiftRouter.get('/handovers', phase7Controller.listHandovers);
shiftRouter.get('/settlements', phase7Controller.listSettlements);
shiftRouter.get('/:id/summary', validateParams(idParamSchema), phase7Controller.getShiftSummary);
shiftRouter.post('/cash-count', validateBody(cashCountSchema), phase7Controller.recordCashCount);
shiftRouter.post('/close', validateBody(closeShiftSchema), phase7Controller.closeShift);
shiftRouter.post('/handovers', validateBody(createHandoverSchema), phase7Controller.createHandover);
shiftRouter.post('/handovers/:id/decide', validateParams(idParamSchema), validateBody(decideHandoverSchema), phase7Controller.decideHandover);
shiftRouter.post('/settlements', validateBody(submitSettlementSchema), phase7Controller.submitSettlement);
shiftRouter.post('/settlements/:id/decide', validateParams(idParamSchema), validateBody(decideSettlementSchema), phase7Controller.decideSettlement);
