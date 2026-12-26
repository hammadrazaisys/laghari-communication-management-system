import { NextFunction, Request, Response } from 'express';
import { supplierService } from '../services/supplierService.js';
import { purchaseService } from '../services/purchaseService.js';

export const purchaseController = {
  async listSuppliers(req: Request, res: Response, next: NextFunction) {
    try {
      const suppliers = await supplierService.listSuppliers(req.auth!, req.query as any);
      res.json({ success: true, suppliers });
    } catch (err) {
      next(err);
    }
  },

  async getSupplier(req: Request, res: Response, next: NextFunction) {
    try {
      const supplier = await supplierService.getSupplierById(req.auth!, String(req.params.id));
      res.json({ success: true, supplier });
    } catch (err) {
      next(err);
    }
  },

  async createSupplier(req: Request, res: Response, next: NextFunction) {
    try {
      const supplier = await supplierService.createSupplier(req.auth!, req.body);
      res.status(201).json({ success: true, supplier });
    } catch (err) {
      next(err);
    }
  },

  async updateSupplier(req: Request, res: Response, next: NextFunction) {
    try {
      const supplier = await supplierService.updateSupplier(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, supplier });
    } catch (err) {
      next(err);
    }
  },

  async getSupplierLedger(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const ledger = await supplierService.getSupplierLedger(req.auth!, String(req.params.id), branchId);
      res.json({ success: true, ...ledger });
    } catch (err) {
      next(err);
    }
  },

  async addSupplierAdjustment(req: Request, res: Response, next: NextFunction) {
    try {
      const entry = await supplierService.addManualAdjustment(req.auth!, String(req.params.id), req.body);
      res.status(201).json({ success: true, entry });
    } catch (err) {
      next(err);
    }
  },

  async listPurchases(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const purchases = await purchaseService.listPurchases(req.auth!, branchId);
      res.json({ success: true, purchases });
    } catch (err) {
      next(err);
    }
  },

  async getPurchase(req: Request, res: Response, next: NextFunction) {
    try {
      const purchase = await purchaseService.getPurchaseById(req.auth!, String(req.params.id));
      res.json({ success: true, purchase });
    } catch (err) {
      next(err);
    }
  },

  async createPurchase(req: Request, res: Response, next: NextFunction) {
    try {
      const purchase = await purchaseService.createPurchase(req.auth!, req.body);
      res.status(201).json({ success: true, purchase });
    } catch (err) {
      next(err);
    }
  },

  async listSupplierPayments(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const payments = await purchaseService.listSupplierPayments(req.auth!, branchId);
      res.json({ success: true, payments });
    } catch (err) {
      next(err);
    }
  },

  async recordSupplierPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const payment = await purchaseService.recordSupplierPayment(req.auth!, req.body);
      res.status(201).json({ success: true, payment });
    } catch (err) {
      next(err);
    }
  },

  async listPurchaseReturns(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const returns = await purchaseService.listPurchaseReturns(req.auth!, branchId);
      res.json({ success: true, returns });
    } catch (err) {
      next(err);
    }
  },

  async postPurchaseReturn(req: Request, res: Response, next: NextFunction) {
    try {
      const ret = await purchaseService.postPurchaseReturn(req.auth!, req.body);
      res.status(201).json({ success: true, return: ret, purchaseReturn: ret });
    } catch (err) {
      next(err);
    }
  },

  async listOutstandingPurchases(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const purchases = await purchaseService.listOutstandingPurchases(req.auth!, branchId);
      res.json({ success: true, purchases });
    } catch (err) {
      next(err);
    }
  },
};
