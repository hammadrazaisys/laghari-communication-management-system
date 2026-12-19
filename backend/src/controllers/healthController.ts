import { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';

export const healthController = {
  async check(_req: Request, res: Response) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ success: true, status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ success: false, status: 'degraded', db: 'disconnected' });
    }
  },
};
