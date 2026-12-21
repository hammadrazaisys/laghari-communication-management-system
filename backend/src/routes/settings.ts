import { Router } from 'express';
import { settingsController } from '../controllers/settingsController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { updateBusinessSettingsSchema } from '../validators/settingsValidator.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/', settingsController.get);
settingsRouter.put('/', requireRole('SUPER_ADMIN'), validateBody(updateBusinessSettingsSchema), settingsController.update);
settingsRouter.post('/reset', requireRole('SUPER_ADMIN'), settingsController.reset);
