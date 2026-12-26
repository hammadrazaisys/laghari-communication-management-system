import { Router } from 'express';
import { inventoryController } from '../controllers/inventoryController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  branchQuerySchema,
  bulkImportSchema,
  createProductSchema,
  createUnitSchema,
  dispatchTransferSchema,
  idParamSchema,
  masterNameSchema,
  openingStockSchema,
  reverseMovementSchema,
  stockAdjustmentSchema,
  stockCountSchema,
  transferIdParamSchema,
  updateMasterSchema,
  updateProductSchema,
  updateUnitSchema,
} from '../validators/inventoryValidator.js';

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth);

// Master Data
inventoryRouter.get('/categories', inventoryController.listCategories);
inventoryRouter.post('/categories', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(masterNameSchema), inventoryController.createCategory);

inventoryRouter.get('/brands', inventoryController.listBrands);
inventoryRouter.post('/brands', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(masterNameSchema), inventoryController.createBrand);

inventoryRouter.get('/units', inventoryController.listUnits);
inventoryRouter.post('/units', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createUnitSchema), inventoryController.createUnit);

inventoryRouter.get('/products', validateQuery(branchQuerySchema), inventoryController.listProducts);
inventoryRouter.post('/products', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(createProductSchema), inventoryController.createProduct);

// Stock Operations
inventoryRouter.post('/opening-stock', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(openingStockSchema), inventoryController.postOpeningStock);
inventoryRouter.post('/bulk-import', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(bulkImportSchema), inventoryController.bulkImport);
inventoryRouter.post('/adjustments', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(stockAdjustmentSchema), inventoryController.postAdjustment);
inventoryRouter.post('/movements/:id/reverse', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(reverseMovementSchema), inventoryController.reverseMovement);
inventoryRouter.post('/transfers', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(dispatchTransferSchema), inventoryController.dispatchTransfer);
inventoryRouter.post('/transfers/:id/receive', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(transferIdParamSchema), inventoryController.receiveTransfer);
inventoryRouter.post('/counts', requireRole('SUPER_ADMIN', 'ADMIN'), validateBody(stockCountSchema), inventoryController.postPhysicalCount);

// Read APIs
inventoryRouter.get('/stock', validateQuery(branchQuerySchema), inventoryController.getBranchStock);
inventoryRouter.get('/valuation', validateQuery(branchQuerySchema), inventoryController.getValuation);
inventoryRouter.get('/movements', validateQuery(branchQuerySchema), inventoryController.getMovements);
inventoryRouter.get('/devices', validateQuery(branchQuerySchema), inventoryController.getDevices);
inventoryRouter.get('/low-stock', validateQuery(branchQuerySchema), inventoryController.getLowStock);
inventoryRouter.get('/out-of-stock', validateQuery(branchQuerySchema), inventoryController.getOutOfStock);
inventoryRouter.get('/transfers', validateQuery(branchQuerySchema), inventoryController.getTransfers);
inventoryRouter.get('/counts', validateQuery(branchQuerySchema), inventoryController.getStockCounts);

// Master Data Updates & Product Detail
inventoryRouter.get('/products/:id', validateParams(idParamSchema), inventoryController.getProductById);
inventoryRouter.patch('/categories/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateMasterSchema), inventoryController.updateCategory);
inventoryRouter.patch('/brands/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateMasterSchema), inventoryController.updateBrand);
inventoryRouter.patch('/units/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateUnitSchema), inventoryController.updateUnit);
inventoryRouter.patch('/products/:id', requireRole('SUPER_ADMIN', 'ADMIN'), validateParams(idParamSchema), validateBody(updateProductSchema), inventoryController.updateProduct);
