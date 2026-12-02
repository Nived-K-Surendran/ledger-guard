import { v4 as uuidv4 } from 'uuid';
import { getRedisClient } from '../config/redisClient.js';
import { logger } from '../utils/logger.js';

export interface LockHandle {
  resource: string;
  token: string;
  ttlMs: number;
}

export class RedisLockService {
  private static readonly DEFAULT_TTL_MS = 5000;
  private static readonly RETRY_DELAY_MS = 50;
  private static readonly MAX_RETRIES = 5;

  /**
   * Acquires a distributed lock using atomic SET NX PX
   */
  static async acquireLock(
    resource: string,
    ttlMs: number = this.DEFAULT_TTL_MS
  ): Promise<LockHandle | null> {
    const redis = getRedisClient();
    const token = uuidv4();
    const lockKey = `lock:${resource}`;

    for (let attempt = 0; attempt <= this.MAX_RETRIES; attempt++) {
      try {
        // Atomic acquisition with TTL
        const result = await redis.set(lockKey, token, 'PX', ttlMs, 'NX');
        if (result === 'OK') {
          return { resource, token, ttlMs };
        }
      } catch (err) {
        logger.warn('Redis lock acquisition attempt failed:', { resource, attempt, error: err });
      }

      if (attempt < this.MAX_RETRIES) {
        // Jittered backoff
        const delay = this.RETRY_DELAY_MS + Math.floor(Math.random() * 30);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    return null;
  }

  /**
   * Releases the distributed lock safely using an atomic Lua script
   * Ensures that a client never releases a lock acquired by another client after timeout
   */
  static async releaseLock(handle: LockHandle): Promise<boolean> {
    const redis = getRedisClient();
    const lockKey = `lock:${handle.resource}`;

    // Lua script: only delete if current value equals the owner's token
    const luaScript = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;

    try {
      const result = await redis.eval(luaScript, 1, lockKey, handle.token);
      return result === 1;
    } catch (err) {
      logger.error('Failed to release Redis lock cleanly:', { resource: handle.resource, error: err });
      return false;
    }
  }

  /**
   * Helper that executes a callback within a secured distributed lock
   */
  static async withLock<T>(
    resource: string,
    ttlMs: number,
    operation: () => Promise<T>
  ): Promise<T> {
    const lock = await this.acquireLock(resource, ttlMs);
    if (!lock) {
      const err = new Error(`Concurrent operation conflict: lock for [${resource}] is held by another worker.`);
      (err as unknown as { statusCode: number }).statusCode = 409;
      throw err;
    }

    try {
      return await operation();
    } finally {
      await this.releaseLock(lock);
    }
  }
}
