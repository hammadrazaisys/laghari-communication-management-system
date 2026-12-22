import { NextFunction, Request, Response } from 'express';
import { userService } from '../services/userService.js';

export const userController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const requestedBranch = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;
      const users = await userService.listUsers(req.auth!, requestedBranch);
      res.json({ success: true, users });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await userService.createUser(req.auth!, req.body);
      res.status(201).json({ success: true, user });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await userService.updateUser(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, user });
    } catch (err) {
      next(err);
    }
  },

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await userService.resetPassword(req.auth!, String(req.params.id));
      res.json({ success: true, tempPassword: result.tempPassword });
    } catch (err) {
      next(err);
    }
  },

  async updateSelfProfile(req: Request, res: Response, next: NextFunction) {
    try {
      const user = await userService.updateSelfProfile(req.auth!, req.body);
      res.json({ success: true, user });
    } catch (err) {
      next(err);
    }
  },
};
