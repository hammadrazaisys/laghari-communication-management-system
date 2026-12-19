import { NextFunction, Request, Response } from 'express';
import { authService } from '../services/authService.js';

export const authController = {
  async bootstrap(req: Request, res: Response, next: NextFunction) {
    try {
      const tokenHeader = typeof req.headers['x-bootstrap-token'] === 'string'
        ? req.headers['x-bootstrap-token']
        : undefined;
      const user = await authService.bootstrapSuperAdmin(tokenHeader, req.body);
      res.status(201).json({ success: true, user });
    } catch (err) {
      next(err);
    }
  },

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { username, password } = req.body;
      const result = await authService.login(username, password);
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      await authService.logout(req.auth!);
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  },

  async me(req: Request, res: Response) {
    res.json({ success: true, user: req.auth });
  },
};
