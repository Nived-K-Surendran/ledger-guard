import Redis from 'ioredis';
import { config } from './env.js';
import { logger } from '../utils/logger.js';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * High-performance In-Memory Redis fallback for local testing & environments
 * where a dedicated external Redis cluster is not active.
 */
class InMemoryRedisFallback {
  private store = new Map<string, MemoryCacheEntry>();
  public isFallback = true;
  public status = 'ready';

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ...args: (string | number)[]): Promise<'OK' | null> {
    let expiresAt: number | null = null;
    let nx = false;

    for (let i = 0; i < args.length; i++) {
      const arg = String(args[i]).toUpperCase();
      if (arg === 'EX') {
        const seconds = Number(args[i + 1]);
        if (!isNaN(seconds)) expiresAt = Date.now() + seconds * 1000;
        i++;
      } else if (arg === 'PX') {
        const ms = Number(args[i + 1]);
        if (!isNaN(ms)) expiresAt = Date.now() + ms;
        i++;
      } else if (arg === 'NX') {
        nx = true;
      }
    }

    if (nx) {
      const existing = await this.get(key);
      if (existing !== null) {
        return null; // Key already exists, NX condition failed
      }
    }

    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async setnx(key: string, value: string): Promise<number> {
    const existing = await this.get(key);
    if (existing !== null) return 0;
    this.store.set(key, { value, expiresAt: null });
    return 1;
  }

  async del(...keys: string[]): Promise<number> {
    let count = 0;
    for (const key of keys) {
      if (this.store.delete(key)) count++;
    }
    return count;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    const remaining = Math.ceil((entry.expiresAt - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  }

  async eval(script: string, _numKeys: number, ...keysAndArgs: string[]): Promise<unknown> {
    // Redlock release script simulation
    const normalizedScript = script.replace(/\s+/g, ' ');
    if (normalizedScript.includes('redis.call("get", KEYS[1]) == ARGV[1]') ||
        normalizedScript.includes('redis.call("get",KEYS[1])==ARGV[1]') ||
        normalizedScript.includes("redis.call('get', KEYS[1]) == ARGV[1]")) {
      const key = keysAndArgs[0];
      const expectedVal = keysAndArgs[1];
      if (!key) return 0;
      const current = await this.get(key);
      if (current === expectedVal) {
        await this.del(key);
        return 1;
      }
      return 0;
    }
    return 1;
  }

  async flushall(): Promise<'OK'> {
    this.store.clear();
    return 'OK';
  }

  async quit(): Promise<void> {
    this.store.clear();
  }
}

export type RedisLike = Redis | InMemoryRedisFallback;

let redisClient: RedisLike;

function createClient(): RedisLike {
  try {
    const client = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
      retryStrategy(times) {
        if (times > 2) {
          logger.warn('Redis connection failed; switching to resilient in-memory Redis fallback.');
          return null; // Stop retrying and fallback
        }
        return Math.min(times * 100, 500);
      },
      lazyConnect: false,
    });

    client.on('error', (err) => {
      // Don't crash process if Redis is down
      logger.debug('Redis client notice:', { error: err.message });
    });

    client.on('connect', () => {
      logger.info('Connected to external Redis cluster at ' + config.redisUrl);
    });

    return client;
  } catch (error) {
    logger.warn('Redis initialization error, falling back to memory store:', { error });
    return new InMemoryRedisFallback();
  }
}

redisClient = createClient();

// If external Redis goes down, provide fallback transparently
export function getRedisClient(): RedisLike {
  if (redisClient.status === 'end' || redisClient.status === 'reconnecting') {
    // If not ready, return fallback
    return inMemoryFallback;
  }
  return redisClient;
}

export const inMemoryFallback = new InMemoryRedisFallback();
export { redisClient };
