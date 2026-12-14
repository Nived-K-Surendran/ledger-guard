import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Connection } from 'mongoose';
import { config } from '../config/env.js';
import { dbPool } from '../config/dbPool.js';
import { logger } from '../utils/logger.js';

export interface TenantJwtPayload {
  tenantId: string;
  role?: 'admin' | 'member';
}

export interface TenantRequest extends Request {
  tenantId?: string;
  tenantDb?: Connection;
  correlationId?: string;
}

export const apiGateway = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ status: 'error', message: 'Missing or invalid Authorization header' });
    return;
  }

  const token = authHeader.slice(7).trim();

  try {
    const decoded = jwt.verify(token, config.jwtSecret) as TenantJwtPayload;
    if (!decoded.tenantId || typeof decoded.tenantId !== 'string') {
      res.status(401).json({ status: 'error', message: 'Invalid tenant claim in token' });
      return;
    }

    const tenantDb = await dbPool.getTenantConnection(decoded.tenantId);
    req.tenantId = decoded.tenantId.trim().toLowerCase();
    req.tenantDb = tenantDb;
    next();
  } catch (error: unknown) {
    logger.warn('Auth gateway rejected request:', {
      error: error instanceof Error ? error.message : 'Invalid token',
    });
    res.status(401).json({ status: 'error', message: 'Unauthorized or expired tenant token' });
  }
};