import rateLimit from 'express-rate-limit';
import { Request } from 'express';
import { config } from '../config/env.js';

export const tenantRateLimiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMaxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    return req.tenantId || req.ip || 'anonymous';
  },
  message: {
    success: false,
    error: 'Rate limit exceeded for this tenant. Please throttle your billing requests.',
  },
});
