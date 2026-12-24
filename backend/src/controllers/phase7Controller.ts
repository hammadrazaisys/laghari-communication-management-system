import { NextFunction, Request, Response } from 'express';
import { expenseService } from '../services/expenseService.js';
import { shiftReconciliationService } from '../services/shiftReconciliationService.js';

export const phase7Controller = {
  async listCategories(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const includeInactive =
        req.query.includeInactive === ('true' as any) || (req.query.includeInactive as any) === true;
      const categories = await expenseService.listCategories(req.auth!, branchId, includeInactive);
      res.json({ success: true, categories });
    } catch (err) {
      next(err);
    }
  },

  async createCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const category = await expenseService.createCategory(req.auth!, req.body);
      res.status(201).json({ success: true, category });
    } catch (err) {
      next(err);
    }
  },

  async updateCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const category = await expenseService.updateCategory(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, category });
    } catch (err) {
      next(err);
    }
  },

  async listExpenses(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const expenses = await expenseService.listExpenses(req.auth!, branchId);
      res.json({ success: true, expenses });
    } catch (err) {
      next(err);
    }
  },

  async postExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const expense = await expenseService.postExpense(req.auth!, req.body);
      res.status(201).json({ success: true, expense });
    } catch (err) {
      next(err);
    }
  },

  async reverseExpense(req: Request, res: Response, next: NextFunction) {
    try {
      const reversal = await expenseService.reverseExpense(req.auth!, req.body);
      res.status(201).json({ success: true, reversal });
    } catch (err) {
      next(err);
    }
  },

  async getShiftSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const summary = await shiftReconciliationService.getShiftSummary(req.auth!, String(req.params.id));
      res.json({ success: true, ...summary });
    } catch (err) {
      next(err);
    }
  },

  async recordCashCount(req: Request, res: Response, next: NextFunction) {
    try {
      const cashCount = await shiftReconciliationService.recordCashCount(req.auth!, req.body);
      res.status(201).json({ success: true, cashCount });
    } catch (err) {
      next(err);
    }
  },

  async closeShift(req: Request, res: Response, next: NextFunction) {
    try {
      const snapshot = await shiftReconciliationService.closeShift(req.auth!, req.body);
      res.status(201).json({ success: true, snapshot });
    } catch (err) {
      next(err);
    }
  },

  async createHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const handover = await shiftReconciliationService.createHandover(req.auth!, req.body);
      res.status(201).json({ success: true, handover });
    } catch (err) {
      next(err);
    }
  },

  async decideHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const handover = await shiftReconciliationService.decideHandover(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, handover });
    } catch (err) {
      next(err);
    }
  },

  async reverseHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const handover = await shiftReconciliationService.reverseHandover(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, handover });
    } catch (err) {
      next(err);
    }
  },

  async getHandover(req: Request, res: Response, next: NextFunction) {
    try {
      const handover = await shiftReconciliationService.getHandoverById(req.auth!, String(req.params.id));
      res.json({ success: true, handover });
    } catch (err) {
      next(err);
    }
  },

  async submitSettlement(req: Request, res: Response, next: NextFunction) {
    try {
      const settlement = await shiftReconciliationService.submitSettlement(req.auth!, req.body);
      res.status(201).json({ success: true, settlement });
    } catch (err) {
      next(err);
    }
  },

  async decideSettlement(req: Request, res: Response, next: NextFunction) {
    try {
      const settlement = await shiftReconciliationService.decideSettlement(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, settlement });
    } catch (err) {
      next(err);
    }
  },

  async listShifts(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const shifts = await shiftReconciliationService.listShifts(req.auth!, branchId, status);
      res.json({ success: true, shifts });
    } catch (err) {
      next(err);
    }
  },

  async listClosingSnapshots(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const snapshots = await shiftReconciliationService.listClosingSnapshots(req.auth!, branchId);
      res.json({ success: true, snapshots });
    } catch (err) {
      next(err);
    }
  },

  async listSettlements(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const settlements = await shiftReconciliationService.listSettlements(req.auth!, branchId, status);
      res.json({ success: true, settlements });
    } catch (err) {
      next(err);
    }
  },

  async getHandoverReceivers(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const result = await shiftReconciliationService.getHandoverReceivers(req.auth!, branchId);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listHandovers(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const handovers = await shiftReconciliationService.listHandovers(req.auth!, branchId, status);
      res.json({ success: true, handovers });
    } catch (err) {
      next(err);
    }
  },
};
