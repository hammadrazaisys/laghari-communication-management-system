import { NextFunction, Request, Response } from 'express';
import { customerService } from '../services/customerService.js';
import { salesService } from '../services/salesService.js';

export const salesController = {
  async listCustomers(req: Request, res: Response, next: NextFunction) {
    try {
      const customers = await customerService.listCustomers(req.auth!, req.query as any);
      res.json({ success: true, customers });
    } catch (err) {
      next(err);
    }
  },

  async getCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      const customer = await customerService.getCustomerById(req.auth!, String(req.params.id));
      res.json({ success: true, customer });
    } catch (err) {
      next(err);
    }
  },

  async createCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      const customer = await customerService.createCustomer(req.auth!, req.body);
      res.status(201).json({ success: true, customer });
    } catch (err) {
      next(err);
    }
  },

  async updateCustomer(req: Request, res: Response, next: NextFunction) {
    try {
      const customer = await customerService.updateCustomer(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, customer });
    } catch (err) {
      next(err);
    }
  },

  async getCustomerLedger(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const ledger = await customerService.getCustomerLedger(req.auth!, String(req.params.id), branchId);
      res.json({ success: true, ...ledger });
    } catch (err) {
      next(err);
    }
  },

  async startShift(req: Request, res: Response, next: NextFunction) {
    try {
      const shift = await salesService.startShift(req.auth!, req.body);
      res.status(201).json({ success: true, shift });
    } catch (err) {
      next(err);
    }
  },

  async getActiveShift(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const shift = await salesService.getActiveShift(req.auth!, branchId);
      res.json({ success: true, shift });
    } catch (err) {
      next(err);
    }
  },

  async listSales(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const sales = await salesService.listSales(req.auth!, branchId);
      res.json({ success: true, sales });
    } catch (err) {
      next(err);
    }
  },

  async getSale(req: Request, res: Response, next: NextFunction) {
    try {
      const sale = await salesService.getSaleById(req.auth!, String(req.params.id));
      res.json({ success: true, sale });
    } catch (err) {
      next(err);
    }
  },

  async postSale(req: Request, res: Response, next: NextFunction) {
    try {
      const sale = await salesService.postSale(req.auth!, req.body);
      res.status(201).json({ success: true, sale });
    } catch (err) {
      next(err);
    }
  },

  async collectCustomerPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const payment = await salesService.collectCustomerPayment(req.auth!, req.body);
      res.status(201).json({ success: true, payment });
    } catch (err) {
      next(err);
    }
  },

  async listSaleReturns(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const returns = await salesService.listSaleReturns(req.auth!, branchId);
      res.json({ success: true, returns });
    } catch (err) {
      next(err);
    }
  },

  async postSaleReturn(req: Request, res: Response, next: NextFunction) {
    try {
      const ret = await salesService.postSaleReturn(req.auth!, req.body);
      res.status(201).json({ success: true, return: ret });
    } catch (err) {
      next(err);
    }
  },

  async listVoidRequests(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const requests = await salesService.listVoidRequests(req.auth!, { branchId, status });
      res.json({ success: true, requests });
    } catch (err) {
      next(err);
    }
  },

  async createVoidRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await salesService.createVoidRequest(req.auth!, req.body);
      res.status(201).json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },

  async approveVoidRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await salesService.approveVoidRequest(req.auth!, String(req.params.id), req.body || {});
      res.json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },

  async rejectVoidRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await salesService.rejectVoidRequest(req.auth!, String(req.params.id), req.body || {});
      res.json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },
};
