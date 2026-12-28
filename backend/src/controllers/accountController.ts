import { NextFunction, Request, Response } from 'express';
import { accountService } from '../services/accountService.js';

export const accountController = {
  async listAccounts(req: Request, res: Response, next: NextFunction) {
    try {
      const accounts = await accountService.listAccounts(req.auth!, req.query as any);
      res.json({ success: true, accounts });
    } catch (err) {
      next(err);
    }
  },

  async getAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const account = await accountService.getAccountById(req.auth!, String(req.params.id));
      res.json({ success: true, account });
    } catch (err) {
      next(err);
    }
  },

  async createAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const account = await accountService.createAccount(req.auth!, req.body);
      res.status(201).json({ success: true, account });
    } catch (err) {
      next(err);
    }
  },

  async updateAccount(req: Request, res: Response, next: NextFunction) {
    try {
      const account = await accountService.updateAccount(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, account });
    } catch (err) {
      next(err);
    }
  },

  async getAccountLedger(req: Request, res: Response, next: NextFunction) {
    try {
      const ledger = await accountService.getAccountLedger(req.auth!, String(req.params.id));
      res.json({ success: true, ...ledger });
    } catch (err) {
      next(err);
    }
  },

  async listTransfers(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const transfers = await accountService.listTransfers(req.auth!, branchId);
      res.json({ success: true, transfers });
    } catch (err) {
      next(err);
    }
  },

  async executeTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await accountService.executeTransfer(req.auth!, req.body);
      res.status(201).json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },

  async reverseTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await accountService.reverseTransfer(
        req.auth!,
        String(req.params.id),
        req.body.reason
      );
      res.json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },

  async getCashCustodySummary(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const summary = await accountService.getCashCustodySummary(req.auth!, branchId);
      res.json({ success: true, ...summary });
    } catch (err) {
      next(err);
    }
  },

  async listSharedMasters(req: Request, res: Response, next: NextFunction) {
    try {
      const masters = await accountService.listSharedMasters(req.auth!);
      res.json({ success: true, masters });
    } catch (err) {
      next(err);
    }
  },

  async listSharedAllocationTransfers(req: Request, res: Response, next: NextFunction) {
    try {
      const masterAccountId =
        typeof req.query.masterAccountId === 'string' ? req.query.masterAccountId : undefined;
      const transfers = await accountService.listSharedAllocationTransfers(req.auth!, masterAccountId);
      res.json({ success: true, transfers });
    } catch (err) {
      next(err);
    }
  },

  async executeSharedAllocationTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await accountService.executeSharedAllocationTransfer(req.auth!, req.body);
      res.status(201).json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },

  async reverseSharedAllocationTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await accountService.reverseSharedAllocationTransfer(
        req.auth!,
        String(req.params.id),
        req.body.reason
      );
      res.json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },
};
