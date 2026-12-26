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

function sanitizeLogText(input: string): string {
  return input
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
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

  if (typeof err === 'object' && err !== null && (err as { type?: string }).type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Uploaded payload is too large (max 3 MB receipt file for AI extraction, 1 MB for standard API requests). Please compress the image or enter manually.',
    });
    return;
  }

  const safeErr =
    err instanceof Error
      ? {
          name: err.name,
          code: (err as { code?: unknown }).code,
          type: (err as { type?: unknown }).type,
          status: (err as { status?: unknown; statusCode?: unknown }).status ?? (err as { statusCode?: unknown }).statusCode,
          message: sanitizeLogText(err.message),
          stack: err.stack ? sanitizeLogText(err.stack.split('\n').slice(0, 6).join('\n')) : undefined,
        }
      : { message: sanitizeLogText(String(err)) };
  console.error('Unhandled error:', safeErr);

  res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    error: 'Internal server error.',
  });
}
