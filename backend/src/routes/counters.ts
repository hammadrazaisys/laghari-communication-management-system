import { Router } from 'express';
import { counterController } from '../controllers/counterController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  counterIdParamSchema,
  counterQuerySchema,
  createCounterSchema,
  updateCounterSchema,
} from '../validators/counterValidator.js';

export const countersRouter = Router();

countersRouter.use(requireAuth);

countersRouter.get('/', validateQuery(counterQuerySchema), counterController.list);
countersRouter.get('/:id', validateParams(counterIdParamSchema), counterController.getById);
countersRouter.post('/', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createCounterSchema), counterController.create);
countersRouter.patch(
  '/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  validateParams(counterIdParamSchema),
  validateBody(updateCounterSchema),
  counterController.update
);
