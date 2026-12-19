import { NextFunction, Request, Response } from 'express';
import { branchService } from '../services/branchService.js';

export const branchController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const branches = await branchService.listBranches(req.auth!);
      res.json({ success: true, branches });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const branch = await branchService.createBranch(req.auth!, req.body);
      res.status(201).json({ success: true, branch });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const branch = await branchService.updateBranch(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, branch });
    } catch (err) {
      next(err);
    }
  },
};
