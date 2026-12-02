import winston from 'winston';
import { config } from '../config/env.js';

const { combine, timestamp, printf, colorize, json } = winston.format;

const consoleFormat = printf(({ level, message, timestamp, correlationId, tenantId, ...meta }) => {
  const corr = correlationId ? ` [corr:${correlationId}]` : '';
  const ten = tenantId ? ` [tenant:${tenantId}]` : '';
  const extra = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  return `[${timestamp}] ${level}${corr}${ten}: ${message}${extra}`;
});

export const logger = winston.createLogger({
  level: config.logLevel,
  format: combine(
    timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
    json()
  ),
  transports: [
    new winston.transports.Console({
      format: combine(
        colorize(),
        timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
        consoleFormat
      ),
    }),
  ],
});
