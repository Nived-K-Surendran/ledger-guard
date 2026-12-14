import { randomUUID } from 'node:crypto';
import { getRedisClient } from '../config/redisClient.js';
import { logger } from '../utils/logger.js';

export interface LockHandle {
  key: string;
  token: string;
}

const RELEASE_LOCK_LUA = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

export class RedisLockService {
  static async acquireLock(resource: string, ttlMs = 7000): Promise<LockHandle | null> {
    const redis = getRedisClient();
    const key = `lock:${resource}`;
    const token = randomUUID();

    try {
      const result = await redis.set(key, token, 'PX', ttlMs, 'NX');
      if (result === 'OK') {
        return { key, token };
      }
      return null;
    } catch (error: unknown) {
      logger.error('Failed to acquire Redis distributed lock:', { resource, error });
      return null;
    }
  }

  static async releaseLock(handle: LockHandle | null): Promise<boolean> {
    if (!handle) return false;
    const redis = getRedisClient();

    try {
      const res = await redis.eval(RELEASE_LOCK_LUA, 1, handle.key, handle.token);
      return Number(res) === 1;
    } catch (error: unknown) {
      logger.debug('Lock release skipped or already expired:', { key: handle.key, error });
      return false;
    }
  }
}