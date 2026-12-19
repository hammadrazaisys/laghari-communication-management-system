import { Router } from 'express';
import { branchController } from '../controllers/branchController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';
import {
  branchIdParamSchema,
  createBranchSchema,
  updateBranchSchema,
} from '../validators/branchValidator.js';

export const branchesRouter = Router();

branchesRouter.use(requireAuth);
branchesRouter.get('/', branchController.list);
branchesRouter.post('/', requireRole('SUPER_ADMIN'), validateBody(createBranchSchema), branchController.create);
branchesRouter.patch(
  '/:id',
  requireRole('SUPER_ADMIN'),
  validateParams(branchIdParamSchema),
  validateBody(updateBranchSchema),
  branchController.update
);
