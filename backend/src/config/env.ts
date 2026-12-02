import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export interface AppConfig {
  port: number;
  nodeEnv: string;
  clientUrl: string;
  mongoUri: string;
  mongoBaseUri: string;
  redisUrl: string;
  jwtSecret: string;
  jwtExpiresIn: string;
  rsaKeySize: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  logLevel: string;
}

export const config: AppConfig = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ledgerguard_master?replicaSet=rs0',
  mongoBaseUri: process.env.MONGODB_BASE_URI || 'mongodb://127.0.0.1:27017',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  jwtSecret: process.env.JWT_SECRET || 'ledgerguard_super_secret_jwt_hmac_signing_key_2026_enterprise',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  rsaKeySize: Number(process.env.RSA_KEY_SIZE) || 2048,
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60000,
  rateLimitMaxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 120,
  logLevel: process.env.LOG_LEVEL || 'info',
};
