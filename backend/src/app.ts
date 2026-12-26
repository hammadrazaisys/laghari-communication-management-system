import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { healthController } from './controllers/healthController.js';
import { authRouter } from './routes/auth.js';
import { branchesRouter } from './routes/branches.js';
import { countersRouter } from './routes/counters.js';
import { usersRouter } from './routes/users.js';
import { inventoryRouter } from './routes/inventory.js';
import { purchasesRouter } from './routes/purchases.js';
import { accountsRouter } from './routes/accounts.js';
import { salesRouter } from './routes/sales.js';
import { moneyServiceRouter } from './routes/moneyServices.js';
import { expenseRouter } from './routes/expenses.js';
import { shiftRouter } from './routes/shifts.js';
import { reportRouter } from './routes/reports.js';
import { settingsRouter } from './routes/settings.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin not allowed: ${origin}`));
      },
      credentials: true,
    })
  );
  // Route-scoped body limit for base64 receipt extraction (keeps global API limit at 1mb)
  app.use('/api/v1/money-services/ai/extract', express.json({ limit: '4mb' }));
  app.use('/api/v1/money-services/easyload/ai/extract', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/', healthController.check);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/branches', branchesRouter);
  app.use('/api/v1/counters', countersRouter);
  app.use('/api/v1/users', usersRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/purchases', purchasesRouter);
  app.use('/api/v1/accounts', accountsRouter);
  app.use('/api/v1/sales', salesRouter);
  app.use('/api/v1/money-services', moneyServiceRouter);
  app.use('/api/v1/expenses', expenseRouter);
  app.use('/api/v1/shifts', shiftRouter);
  app.use('/api/v1/reports', reportRouter);
  app.use('/api/v1/settings', settingsRouter);

  app.use(errorHandler);
  return app;
}
