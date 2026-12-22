import { Router } from 'express';
import { userController } from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  updateSelfProfileSchema,
  updateUserSchema,
  userIdParamSchema,
} from '../validators/userValidator.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.patch(
  '/me/profile',
  validateBody(updateSelfProfileSchema),
  userController.updateSelfProfile
);
usersRouter.get(
  '/',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  validateQuery(listUsersQuerySchema),
  userController.list
);
usersRouter.post(
  '/',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  validateBody(createUserSchema),
  userController.create
);
usersRouter.patch(
  '/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  validateParams(userIdParamSchema),
  validateBody(updateUserSchema),
  userController.update
);
usersRouter.post(
  '/:id/reset-password',
  requireRole('SUPER_ADMIN'),
  validateParams(userIdParamSchema),
  userController.resetPassword
);
