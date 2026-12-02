import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger.js';
import { getAuditLogModel } from '../models/auditLog.js';

export function traceLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  const correlationId = (req.headers['x-correlation-id'] as string) || uuidv4();
  req.correlationId = correlationId;
  res.setHeader('X-Correlation-ID', correlationId);

  const startTime = Date.now();
  const { method, originalUrl, ip } = req;

  // Intercept response finish
  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const statusCode = res.statusCode;
    const tenantId = req.tenantId || 'unauthenticated';

    logger.info(`${method} ${originalUrl} ${statusCode} - ${durationMs}ms`, {
      correlationId,
      tenantId,
      statusCode,
      durationMs,
      ip,
    });

    // If request was authenticated and tenantDb is available, persist trace to AuditLog
    if (req.tenantDb && req.tenantId) {
      try {
        const AuditLog = getAuditLogModel(req.tenantDb);
        const action = `${method} ${originalUrl.split('?')[0]}`;
        const signatureVerified = Boolean(req.verifiedPublicKey);

        // Async fire-and-forget audit entry
        AuditLog.create({
          tenantId: req.tenantId,
          correlationId,
          action,
          endpoint: originalUrl,
          method,
          statusCode,
          ipAddress: ip || '127.0.0.1',
          signatureVerified,
          signerPublicKeyThumbprint: req.verifiedPublicKey,
          details: {
            durationMs,
            userAgent: req.headers['user-agent'] || '',
            idempotencyKey: req.idempotencyKey,
          },
          timestamp: new Date(),
        }).catch((err) => {
          logger.debug('AuditLog persistence notice:', { error: err.message });
        });
      } catch (err) {
        logger.debug('Failed to write audit log:', { error: (err as Error).message });
      }
    }
  });

  next();
}
