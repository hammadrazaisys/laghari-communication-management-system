import { Router } from 'express';
import { phase7Controller } from '../controllers/phase7Controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  idParamSchema,
  phase7QuerySchema,
  reverseExpenseSchema,
  updateExpenseCategorySchema,
} from '../validators/phase7Validator.js';

export const expenseRouter = Router();

expenseRouter.use(requireAuth);

expenseRouter.get('/categories', validateQuery(phase7QuerySchema), phase7Controller.listCategories);
expenseRouter.post('/categories', validateBody(createExpenseCategorySchema), phase7Controller.createCategory);
expenseRouter.patch('/categories/:id', validateParams(idParamSchema), validateBody(updateExpenseCategorySchema), phase7Controller.updateCategory);
expenseRouter.get('/', validateQuery(phase7QuerySchema), phase7Controller.listExpenses);
expenseRouter.post('/', validateBody(createExpenseSchema), phase7Controller.postExpense);
expenseRouter.post('/reversals', validateBody(reverseExpenseSchema), phase7Controller.reverseExpense);
