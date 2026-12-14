import { Request, Response, NextFunction } from 'express';
import { getRedisClient } from '../config/redisClient.js';

export function createRateLimiter(windowSeconds = 60, maxRequests = 60) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const redis = getRedisClient();
    const clientIp = req.ip || 'unknown_ip';
    const key = `ratelimit:${clientIp}:${Math.floor(Date.now() / (windowSeconds * 1000))}`;

    const current = await redis.get(key);
    const count = current ? Number(current) : 0;

    if (count >= maxRequests) {
      res.status(429).json({
        status: 'error',
        message: 'Too many requests. Please slow down and retry shortly.',
      });
      return;
    }

    await redis.set(key, String(count + 1), 'EX', windowSeconds);
    next();
  };
}