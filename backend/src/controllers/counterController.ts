import { NextFunction, Request, Response } from 'express';
import { counterService } from '../services/counterService.js';

export const counterController = {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const counters = await counterService.listCounters(req.auth!, req.query as any);
      res.json({ success: true, counters });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      const counter = await counterService.getCounterById(req.auth!, String(req.params.id));
      res.json({ success: true, counter });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const counter = await counterService.createCounter(req.auth!, req.body);
      res.status(201).json({ success: true, counter });
    } catch (err) {
      next(err);
    }
  },

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const counter = await counterService.updateCounter(req.auth!, String(req.params.id), req.body);
      res.json({ success: true, counter });
    } catch (err) {
      next(err);
    }
  },
};
