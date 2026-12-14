import { Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { TenantRequest } from './authGateway.js';
import { logger } from '../utils/logger.js';

export const traceLogger = (req: TenantRequest, res: Response, next: NextFunction): void => {
  const correlationId = req.header('x-correlation-id') || `corr_${randomUUID().slice(0, 12)}`;
  req.correlationId = correlationId;
  res.setHeader('x-correlation-id', correlationId);

  const start = performance.now();

  res.on('finish', () => {
    const durationMs = Number((performance.now() - start).toFixed(2));
    logger.info(`${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs}ms)`, {
      correlationId,
      tenantId: req.tenantId ?? 'anonymous',
    });
  });

  next();
};