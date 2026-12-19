import { NextFunction, Request, Response } from 'express';
import { reportService } from '../services/reportService.js';

export const reportController = {
  async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getDashboard(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },

  async getProfitAndLoss(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getProfitAndLoss(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },

  async getSalesReport(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getSalesReport(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },

  async getInventoryReport(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getInventoryReport(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },

  async getReceivablesAndPayables(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getReceivablesAndPayables(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },

  async getAccountAndCashFlowReport(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await reportService.getAccountAndCashFlowReport(req.auth!, req.query as any);
      res.json({ success: true, ...data });
    } catch (err) {
      next(err);
    }
  },
};
