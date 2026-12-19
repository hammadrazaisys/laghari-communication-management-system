import { NextFunction, Request, Response } from 'express';
import Joi from 'joi';

export class AppError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (Joi.isError(err)) {
    const details: Record<string, string[]> = {};
    for (const d of err.details) {
      const key = d.path.join('.') || 'root';
      if (!details[key]) details[key] = [];
      details[key].push(d.message);
    }
    res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      error: 'Invalid request payload.',
      details,
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code,
      error: err.message,
    });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: 'Internal server error.',
  });
}
