import { Request, Response, NextFunction } from 'express';
import { easyLoadAdminService } from '../services/easyLoadAdminService.js';

export const easyLoadAdminController = {
  async listTransactions(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const networkId = typeof req.query.networkId === 'string' ? req.query.networkId : undefined;
      const transactions = await easyLoadAdminService.listTransactions(req.auth!, branchId, networkId);
      res.json({ success: true, transactions });
    } catch (err) {
      next(err);
    }
  },
  async listVendors(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const vendors = await easyLoadAdminService.listVendors(req.auth!, branchId);
      res.json({ success: true, vendors });
    } catch (err) {
      next(err);
    }
  },
  async createVendor(req: Request, res: Response, next: NextFunction) {
    try {
      const vendor = await easyLoadAdminService.createVendor(req.auth!, req.body);
      res.status(201).json({ success: true, vendor });
    } catch (err) {
      next(err);
    }
  },
  async updateVendor(req: Request, res: Response, next: NextFunction) {
    try {
      const vendor = await easyLoadAdminService.updateVendor(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, vendor });
    } catch (err) {
      next(err);
    }
  },
  async listPackages(req: Request, res: Response, next: NextFunction) {
    try {
      const networkId = typeof req.query.networkId === 'string' ? req.query.networkId : undefined;
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const packages = await easyLoadAdminService.listPackages(networkId, req.auth, branchId);
      res.json({ success: true, packages });
    } catch (err) {
      next(err);
    }
  },
  async createPackage(req: Request, res: Response, next: NextFunction) {
    try {
      const pkg = await easyLoadAdminService.createPackage(req.auth!, req.body);
      res.status(201).json({ success: true, package: pkg });
    } catch (err) {
      next(err);
    }
  },
  async updatePackage(req: Request, res: Response, next: NextFunction) {
    try {
      const pkg = await easyLoadAdminService.updatePackage(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, package: pkg });
    } catch (err) {
      next(err);
    }
  },
  async updateNetwork(req: Request, res: Response, next: NextFunction) {
    try {
      const network = await easyLoadAdminService.updateNetwork(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, network });
    } catch (err) {
      next(err);
    }
  },
  async postVendorReturn(req: Request, res: Response, next: NextFunction) {
    try {
      const entry = await easyLoadAdminService.postVendorReturn(req.auth!, String(req.params.id), req.body);
      res.status(201).json({ success: true, entry });
    } catch (err) {
      next(err);
    }
  },
  async reverseEasyLoad(req: Request, res: Response, next: NextFunction) {
    try {
      const transaction = await easyLoadAdminService.reverseEasyLoad(req.auth!, req.body);
      res.json({ success: true, transaction });
    } catch (err) {
      next(err);
    }
  },
  async listReversalRequests(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const requests = await easyLoadAdminService.listReversalRequests(req.auth!, { branchId, status });
      res.json({ success: true, requests });
    } catch (err) {
      next(err);
    }
  },
  async createReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await easyLoadAdminService.createReversalRequest(req.auth!, req.body);
      res.status(201).json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },
  async approveReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await easyLoadAdminService.approveReversalRequest(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },
  async rejectReversalRequest(req: Request, res: Response, next: NextFunction) {
    try {
      const request = await easyLoadAdminService.rejectReversalRequest(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, request });
    } catch (err) {
      next(err);
    }
  },
  async listPurchases(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId : undefined;
      const purchases = await easyLoadAdminService.listPurchases(req.auth!, branchId, vendorId);
      res.json({ success: true, purchases });
    } catch (err) {
      next(err);
    }
  },
  async postPurchase(req: Request, res: Response, next: NextFunction) {
    try {
      const purchase = await easyLoadAdminService.postVendorPurchase(req.auth!, req.body);
      res.status(201).json({ success: true, purchase });
    } catch (err) {
      next(err);
    }
  },
  async getVendorLedger(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const ledger = await easyLoadAdminService.getVendorLedger(req.auth!, String(req.params.id), branchId);
      res.json({ success: true, ...ledger });
    } catch (err) {
      next(err);
    }
  },
  async postVendorPayment(req: Request, res: Response, next: NextFunction) {
    try {
      const entry = await easyLoadAdminService.postVendorPayment(req.auth!, String(req.params.id), req.body);
      res.status(201).json({ success: true, entry });
    } catch (err) {
      next(err);
    }
  },
};
