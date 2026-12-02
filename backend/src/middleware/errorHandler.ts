import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';

interface AppError extends Error {
  statusCode?: number;
  code?: number | string;
}

export function globalErrorHandler(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.statusCode || (typeof err.code === 'number' && err.code >= 400 && err.code < 600 ? err.code : 500);
  const correlationId = req.correlationId || 'unknown';

  logger.error('Unhandled API Error:', {
    message: err.message,
    statusCode,
    correlationId,
    tenantId: req.tenantId,
    stack: err.stack,
  });

  res.status(statusCode).json({
    success: false,
    error: err.message || 'Internal Server Error',
    correlationId,
    code: err.code || 'SERVER_ERROR',
  });
}
