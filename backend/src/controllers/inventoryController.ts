import { NextFunction, Request, Response } from 'express';
import { inventoryMasterService } from '../services/inventoryMasterService.js';
import { stockMovementService } from '../services/stockMovementService.js';

export const inventoryController = {
  async listCategories(_req: Request, res: Response, next: NextFunction) {
    try {
      const categories = await inventoryMasterService.listCategories();
      res.json({ success: true, categories });
    } catch (err) {
      next(err);
    }
  },

  async createCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const category = await inventoryMasterService.createCategory(req.auth!, req.body.name);
      res.status(201).json({ success: true, category });
    } catch (err) {
      next(err);
    }
  },

  async listBrands(_req: Request, res: Response, next: NextFunction) {
    try {
      const brands = await inventoryMasterService.listBrands();
      res.json({ success: true, brands });
    } catch (err) {
      next(err);
    }
  },

  async createBrand(req: Request, res: Response, next: NextFunction) {
    try {
      const brand = await inventoryMasterService.createBrand(req.auth!, req.body.name);
      res.status(201).json({ success: true, brand });
    } catch (err) {
      next(err);
    }
  },

  async listUnits(_req: Request, res: Response, next: NextFunction) {
    try {
      const units = await inventoryMasterService.listUnits();
      res.json({ success: true, units });
    } catch (err) {
      next(err);
    }
  },

  async createUnit(req: Request, res: Response, next: NextFunction) {
    try {
      const unit = await inventoryMasterService.createUnit(
        req.auth!,
        req.body.name,
        req.body.shortName
      );
      res.status(201).json({ success: true, unit });
    } catch (err) {
      next(err);
    }
  },

  async listProducts(req: Request, res: Response, next: NextFunction) {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const products = await inventoryMasterService.listProducts(search);
      res.json({ success: true, products });
    } catch (err) {
      next(err);
    }
  },

  async createProduct(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await inventoryMasterService.createProduct(req.auth!, req.body);
      res.status(201).json({ success: true, product });
    } catch (err) {
      next(err);
    }
  },

  async postOpeningStock(req: Request, res: Response, next: NextFunction) {
    try {
      const movement = await stockMovementService.postOpeningStock(req.auth!, req.body);
      res.status(201).json({ success: true, movement });
    } catch (err) {
      next(err);
    }
  },

  async postAdjustment(req: Request, res: Response, next: NextFunction) {
    try {
      const movement = await stockMovementService.postAdjustment(req.auth!, req.body);
      res.status(201).json({ success: true, movement });
    } catch (err) {
      next(err);
    }
  },

  async dispatchTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await stockMovementService.dispatchTransfer(req.auth!, req.body);
      res.status(201).json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },

  async receiveTransfer(req: Request, res: Response, next: NextFunction) {
    try {
      const transfer = await stockMovementService.receiveTransfer(req.auth!, String(req.params.id));
      res.json({ success: true, transfer });
    } catch (err) {
      next(err);
    }
  },

  async postPhysicalCount(req: Request, res: Response, next: NextFunction) {
    try {
      const session = await stockMovementService.postPhysicalCount(req.auth!, req.body);
      res.status(201).json({ success: true, session });
    } catch (err) {
      next(err);
    }
  },

  async getBranchStock(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const stock = await stockMovementService.getBranchStock(req.auth!, branchId);
      res.json({ success: true, stock });
    } catch (err) {
      next(err);
    }
  },

  async getValuation(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const valuation = await stockMovementService.getValuation(req.auth!, branchId);
      res.json({ success: true, valuation });
    } catch (err) {
      next(err);
    }
  },

  async getMovements(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const movements = await stockMovementService.getMovements(req.auth!, branchId);
      res.json({ success: true, movements });
    } catch (err) {
      next(err);
    }
  },

  async bulkImport(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await inventoryMasterService.bulkImportProducts(req.auth!, req.body);
      res.status(201).json({ success: true, result });
    } catch (err) {
      next(err);
    }
  },

  async reverseMovement(req: Request, res: Response, next: NextFunction) {
    try {
      const reversal = await stockMovementService.reverseMovement(
        req.auth!,
        String(req.params.id),
        req.body.reason
      );
      res.status(201).json({ success: true, movement: reversal });
    } catch (err) {
      next(err);
    }
  },

  async getDevices(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const imei = typeof req.query.imei === 'string' ? req.query.imei : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const devices = await stockMovementService.getDevices(req.auth!, branchId, imei, search);
      res.json({ success: true, devices });
    } catch (err) {
      next(err);
    }
  },

  async getProductById(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await inventoryMasterService.getProductById(String(req.params.id));
      res.json({ success: true, product });
    } catch (err) {
      next(err);
    }
  },

  async updateCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const category = await inventoryMasterService.updateCategory(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, category });
    } catch (err) {
      next(err);
    }
  },

  async updateBrand(req: Request, res: Response, next: NextFunction) {
    try {
      const brand = await inventoryMasterService.updateBrand(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, brand });
    } catch (err) {
      next(err);
    }
  },

  async updateUnit(req: Request, res: Response, next: NextFunction) {
    try {
      const unit = await inventoryMasterService.updateUnit(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, unit });
    } catch (err) {
      next(err);
    }
  },

  async updateProduct(req: Request, res: Response, next: NextFunction) {
    try {
      const product = await inventoryMasterService.updateProduct(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, product });
    } catch (err) {
      next(err);
    }
  },

  async getLowStock(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const items = await stockMovementService.getLowStock(req.auth!, branchId);
      res.json({ success: true, items });
    } catch (err) {
      next(err);
    }
  },

  async getOutOfStock(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const items = await stockMovementService.getOutOfStock(req.auth!, branchId);
      res.json({ success: true, items });
    } catch (err) {
      next(err);
    }
  },

  async getTransfers(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const transfers = await stockMovementService.getTransfers(req.auth!, branchId);
      res.json({ success: true, transfers });
    } catch (err) {
      next(err);
    }
  },

  async getStockCounts(req: Request, res: Response, next: NextFunction) {
    try {
      const branchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const counts = await stockMovementService.getStockCounts(req.auth!, branchId);
      res.json({ success: true, counts });
    } catch (err) {
      next(err);
    }
  },
};
