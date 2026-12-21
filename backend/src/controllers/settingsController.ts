import { Request, Response, NextFunction } from 'express';
import { settingsService } from '../services/settingsService.js';

export const settingsController = {
  async get(_req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await settingsService.get();
      res.json({ success: true, settings });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await settingsService.update(req.body, req.auth?.userId);
      res.json({ success: true, settings });
    } catch (err) {
      next(err);
    }
  },

  async reset(req: Request, res: Response, next: NextFunction) {
    try {
      const settings = await settingsService.reset(req.auth?.userId);
      res.json({ success: true, settings });
    } catch (err) {
      next(err);
    }
  },
};
