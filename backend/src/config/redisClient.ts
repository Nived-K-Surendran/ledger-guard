import Redis from 'ioredis';
import { config } from './env.js';
import { logger } from '../utils/logger.js';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

class InMemoryRedisFallback {
  private store = new Map<string, MemoryCacheEntry>();
  public readonly isFallback = true;
  public status: 'ready' | 'end' = 'ready';

  private isExpired(entry: MemoryCacheEntry): boolean {
    return entry.expiresAt !== null && Date.now() > entry.expiresAt;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (this.isExpired(entry)) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ...args: Array<string | number>): Promise<'OK' | null> {
    let expiresAt: number | null = null;
    let nx = false;
    let xx = false;

    let i = 0;
    while (i < args.length) {
      const flag = String(args[i]).toUpperCase();
      if (flag === 'EX' && i + 1 < args.length) {
        const seconds = Number(args[i + 1]);
        if (!Number.isNaN(seconds) && seconds > 0) {
          expiresAt = Date.now() + seconds * 1000;
        }
        i += 2;
      } else if (flag === 'PX' && i + 1 < args.length) {
        const ms = Number(args[i + 1]);
        if (!Number.isNaN(ms) && ms > 0) {
          expiresAt = Date.now() + ms;
        }
        i += 2;
      } else if (flag === 'NX') {
        nx = true;
        i += 1;
      } else if (flag === 'XX') {
        xx = true;
        i += 1;
      } else {
        i += 1;
      }
    }

    const existing = await this.get(key);
    if (nx && existing !== null) {
      return null;
    }
    if (xx && existing === null) {
      return null;
    }

    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async setnx(key: string, value: string): Promise<number> {
    const res = await this.set(key, value, 'NX');
    return res === 'OK' ? 1 : 0;
  }

  async del(...keys: string[]): Promise<number> {
    let count = 0;
    for (const key of keys) {
      if (this.store.delete(key)) {
        count++;
      }
    }
    return count;
  }

  async expire(key: string, seconds: number): Promise<number> {
    const entry = this.store.get(key);
    if (!entry || this.isExpired(entry)) {
      this.store.delete(key);
      return 0;
    }
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return -2;
    if (this.isExpired(entry)) {
      this.store.delete(key);
      return -2;
    }
    if (entry.expiresAt === null) return -1;
    const remaining = Math.ceil((entry.expiresAt - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  }

  async eval(script: string, _numKeys: number, ...keysAndArgs: string[]): Promise<number> {
    const normalized = script.replace(/\s+/g, ' ');
    const checksOwner =
      normalized.includes('redis.call("get", KEYS[1]) == ARGV[1]') ||
      normalized.includes('redis.call("get",KEYS[1])==ARGV[1]') ||
      normalized.includes("redis.call('get', KEYS[1]) == ARGV[1]");

    if (checksOwner) {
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
    this.status = 'end';
  }
}

export type RedisLike = Redis | InMemoryRedisFallback;

const inMemoryFallback = new InMemoryRedisFallback();

function createRedisClient(): RedisLike {
  if (!config.redisUrl) {
    logger.warn('No REDIS_URL configured; using in-memory Redis fallback.');
    return inMemoryFallback;
  }

  try {
    const client = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
      retryStrategy(times: number): number | null {
        if (times > 2) {
          logger.warn(
            'Redis connection failed; switching to resilient in-memory Redis fallback.',
          );
          return null;
        }
        return Math.min(times * 100, 500);
      },
    });

    client.on('error', (err: Error) => {
      logger.debug('Redis client notice:', { error: err.message });
    });

    client.on('connect', () => {
      logger.info(`Connected to external Redis cluster at ${config.redisUrl}`);
    });

    return client;
  } catch (error) {
    logger.warn('Redis initialization error, falling back to memory store:', { error });
    return inMemoryFallback;
  }
}

const redisClient: RedisLike = createRedisClient();

export function getRedisClient(): RedisLike {
  if (redisClient === inMemoryFallback) {
    return inMemoryFallback;
  }

  const status = redisClient.status;
  if (status === 'ready') {
    return redisClient;
  }

  return inMemoryFallback;
}

export { inMemoryFallback, redisClient };