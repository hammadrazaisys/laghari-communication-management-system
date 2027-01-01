import { Router } from 'express';
import { inventoryController } from '../controllers/inventoryController.js';
import { requireAnyPermission, requireAuth, requireRole } from '../middleware/auth.js';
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

// Master Data (read endpoints remain available to SALES for POS lookups)
inventoryRouter.get('/categories', inventoryController.listCategories);
inventoryRouter.post(
  '/categories',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCT_CATEGORIES', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(masterNameSchema),
  inventoryController.createCategory
);

inventoryRouter.get('/brands', inventoryController.listBrands);
inventoryRouter.post(
  '/brands',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_BRANDS', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(masterNameSchema),
  inventoryController.createBrand
);

inventoryRouter.get('/units', inventoryController.listUnits);
inventoryRouter.post(
  '/units',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCT_CATEGORIES', 'MANAGE_BRANDS', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(createUnitSchema),
  inventoryController.createUnit
);

inventoryRouter.get('/products', validateQuery(branchQuerySchema), inventoryController.listProducts);
inventoryRouter.post(
  '/products',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(createProductSchema),
  inventoryController.createProduct
);

// Stock Operations
inventoryRouter.post(
  '/opening-stock',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_OPENING_STOCK', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(openingStockSchema),
  inventoryController.postOpeningStock
);
inventoryRouter.post(
  '/bulk-import',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_OPENING_STOCK', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateBody(bulkImportSchema),
  inventoryController.bulkImport
);
inventoryRouter.post(
  '/adjustments',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_STOCK_ADJUSTMENT', 'APPROVE_STOCK_ADJUSTMENT', 'MANAGE_INVENTORY'),
  validateBody(stockAdjustmentSchema),
  inventoryController.postAdjustment
);
inventoryRouter.post(
  '/movements/:id/reverse',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_STOCK_ADJUSTMENT', 'APPROVE_STOCK_ADJUSTMENT', 'MANAGE_INVENTORY'),
  validateParams(idParamSchema),
  validateBody(reverseMovementSchema),
  inventoryController.reverseMovement
);
inventoryRouter.post(
  '/transfers',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_BRANCH_TRANSFER', 'DISPATCH_BRANCH_TRANSFER', 'MANAGE_INVENTORY'),
  validateBody(dispatchTransferSchema),
  inventoryController.dispatchTransfer
);
inventoryRouter.post(
  '/transfers/:id/receive',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('RECEIVE_BRANCH_TRANSFER', 'MANAGE_INVENTORY'),
  validateParams(transferIdParamSchema),
  inventoryController.receiveTransfer
);
inventoryRouter.post(
  '/counts',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_PHYSICAL_COUNT', 'APPROVE_PHYSICAL_COUNT', 'MANAGE_INVENTORY'),
  validateBody(stockCountSchema),
  inventoryController.postPhysicalCount
);

// Read APIs (/stock and /devices stay available to SALES for POS lookups)
inventoryRouter.get('/stock', validateQuery(branchQuerySchema), inventoryController.getBranchStock);
inventoryRouter.get(
  '/valuation',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_STOCK_VALUATION', 'VIEW_INVENTORY', 'MANAGE_INVENTORY'),
  validateQuery(branchQuerySchema),
  inventoryController.getValuation
);
inventoryRouter.get(
  '/movements',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_STOCK_LEDGER', 'VIEW_INVENTORY', 'MANAGE_INVENTORY'),
  validateQuery(branchQuerySchema),
  inventoryController.getMovements
);
inventoryRouter.get('/devices', validateQuery(branchQuerySchema), inventoryController.getDevices);
inventoryRouter.get(
  '/low-stock',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_INVENTORY', 'MANAGE_INVENTORY'),
  validateQuery(branchQuerySchema),
  inventoryController.getLowStock
);
inventoryRouter.get(
  '/out-of-stock',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('VIEW_INVENTORY', 'MANAGE_INVENTORY'),
  validateQuery(branchQuerySchema),
  inventoryController.getOutOfStock
);
inventoryRouter.get(
  '/transfers',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission(
    'CREATE_BRANCH_TRANSFER',
    'DISPATCH_BRANCH_TRANSFER',
    'RECEIVE_BRANCH_TRANSFER',
    'VIEW_INVENTORY',
    'MANAGE_INVENTORY'
  ),
  validateQuery(branchQuerySchema),
  inventoryController.getTransfers
);
inventoryRouter.get(
  '/counts',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('CREATE_PHYSICAL_COUNT', 'APPROVE_PHYSICAL_COUNT', 'VIEW_INVENTORY', 'MANAGE_INVENTORY'),
  validateQuery(branchQuerySchema),
  inventoryController.getStockCounts
);

// Master Data Updates & Product Detail
inventoryRouter.get('/products/:id', validateParams(idParamSchema), inventoryController.getProductById);
inventoryRouter.patch(
  '/categories/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCT_CATEGORIES', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateParams(idParamSchema),
  validateBody(updateMasterSchema),
  inventoryController.updateCategory
);
inventoryRouter.patch(
  '/brands/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_BRANDS', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateParams(idParamSchema),
  validateBody(updateMasterSchema),
  inventoryController.updateBrand
);
inventoryRouter.patch(
  '/units/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCT_CATEGORIES', 'MANAGE_BRANDS', 'MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateParams(idParamSchema),
  validateBody(updateUnitSchema),
  inventoryController.updateUnit
);
inventoryRouter.patch(
  '/products/:id',
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireAnyPermission('MANAGE_PRODUCTS', 'MANAGE_INVENTORY'),
  validateParams(idParamSchema),
  validateBody(updateProductSchema),
  inventoryController.updateProduct
);
