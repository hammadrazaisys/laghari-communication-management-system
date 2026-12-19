import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { bootstrapSchema, loginSchema } from '../validators/authValidator.js';

export const authRouter = Router();

authRouter.post('/bootstrap', validateBody(bootstrapSchema), authController.bootstrap);
authRouter.post('/login', validateBody(loginSchema), authController.login);
authRouter.post('/logout', requireAuth, authController.logout);
authRouter.get('/me', requireAuth, authController.me);
