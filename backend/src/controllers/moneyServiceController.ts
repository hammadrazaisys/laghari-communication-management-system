import { NextFunction, Request, Response } from 'express';
import { moneyServiceEngine } from '../services/moneyServiceEngine.js';
import { aiReceiptService } from '../services/aiReceiptService.js';

export const moneyServiceController = {
  async listProviders(_req: Request, res: Response, next: NextFunction) {
    try {
      const providers = await moneyServiceEngine.listProviders();
      res.json({ success: true, providers });
    } catch (err) {
      next(err);
    }
  },

  async createProvider(req: Request, res: Response, next: NextFunction) {
    try {
      const provider = await moneyServiceEngine.createProvider(req.auth!, req.body);
      res.status(201).json({ success: true, provider });
    } catch (err) {
      next(err);
    }
  },

  async listFeeRules(req: Request, res: Response, next: NextFunction) {
    try {
      const feeRules = await moneyServiceEngine.listFeeRules(req.auth!, req.query as any);
      res.json({ success: true, feeRules });
    } catch (err) {
      next(err);
    }
  },

  async getFeeRule(req: Request, res: Response, next: NextFunction) {
    try {
      const feeRule = await moneyServiceEngine.getFeeRuleById(req.auth!, String(req.params.id));
      res.json({ success: true, feeRule });
    } catch (err) {
      next(err);
    }
  },

  async createFeeRule(req: Request, res: Response, next: NextFunction) {
    try {
      const feeRule = await moneyServiceEngine.createFeeRule(req.auth!, req.body);
      res.status(201).json({ success: true, feeRule });
    } catch (err) {
      next(err);
    }
  },

  async updateFeeRule(req: Request, res: Response, next: NextFunction) {
    try {
      const feeRule = await moneyServiceEngine.updateFeeRule(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, feeRule });
    } catch (err) {
      next(err);
    }
  },

  async createDraft(req: Request, res: Response, next: NextFunction) {
    try {
      const draft = await moneyServiceEngine.createDraft(req.auth!, req.body);
      res.status(201).json({ success: true, draft });
    } catch (err) {
      next(err);
    }
  },

  async postTransaction(req: Request, res: Response, next: NextFunction) {
    try {
      const transaction = await moneyServiceEngine.postMoneyService(req.auth!, req.body);
      res.status(201).json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  },

  async reverseTransaction(req: Request, res: Response, next: NextFunction) {
    try {
      const reversal = await moneyServiceEngine.reverseMoneyService(req.auth!, req.body);
      res.status(201).json({ success: true, reversal });
    } catch (err) {
      next(err);
    }
  },

  async listReversalRequests(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const requests = await moneyServiceEngine.listReversalRequests(req.auth!, { branchId, status });
      res.json({ success: true, requests });
    } catch (err) {
      next(err);
    }
  },

  async createReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await moneyServiceEngine.createReversalRequest(req.auth!, req.body);
      res.status(201).json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },

  async approveReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await moneyServiceEngine.approveReversalRequest(
        req.auth!,
        String(req.params.id),
        req.body || {}
      );
      res.json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },

  async rejectReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await moneyServiceEngine.rejectReversalRequest(
        req.auth!,
        String(req.params.id),
        req.body || {}
      );
      res.json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },

  async getTransaction(req: Request, res: Response, next: NextFunction) {
    try {
      const transaction = await moneyServiceEngine.getTransactionById(req.auth!, String(req.params.id));
      res.json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  },

  async listTransactions(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const transactions = await moneyServiceEngine.listTransactions(req.auth!, branchId);
      res.json({ success: true, transactions });
    } catch (err) {
      next(err);
    }
  },

  async listEasyLoadNetworks(_req: Request, res: Response, next: NextFunction) {
    try {
      const networks = await moneyServiceEngine.listEasyLoadNetworks();
      res.json({ success: true, networks });
    } catch (err) {
      next(err);
    }
  },

  async createEasyLoadNetwork(req: Request, res: Response, next: NextFunction) {
    try {
      const network = await moneyServiceEngine.createEasyLoadNetwork(req.auth!, req.body);
      res.status(201).json({ success: true, network });
    } catch (err) {
      next(err);
    }
  },

  async postEasyLoad(req: Request, res: Response, next: NextFunction) {
    try {
      const transaction = await moneyServiceEngine.postEasyLoad(req.auth!, req.body);
      res.status(201).json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  },

  async extractReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await aiReceiptService.extractReceipt(req.auth!, req.body);
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async extractEasyLoadReceipt(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await aiReceiptService.extractEasyLoadReceipt(req.auth!, req.body);
      res.status(201).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getAIUsageSummary(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const summary = await aiReceiptService.getUsageSummary(req.auth!, branchId);
      res.json({ success: true, ...summary });
    } catch (err) {
      next(err);
    }
  },
};
