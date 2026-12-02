import { Request, Response, NextFunction } from 'express';

export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;

  if (!idempotencyKey || idempotencyKey.trim().length === 0) {
    res.status(400).json({
      success: false,
      error: 'Missing mandatory X-Idempotency-Key header for billing transaction.',
      correlationId: req.correlationId,
    });
    return;
  }

  // Key length and character hygiene check
  const sanitized = idempotencyKey.trim();
  if (sanitized.length < 8 || sanitized.length > 128) {
    res.status(400).json({
      success: false,
      error: 'X-Idempotency-Key must be between 8 and 128 characters.',
      correlationId: req.correlationId,
    });
    return;
  }

  req.idempotencyKey = sanitized;
  next();
}
