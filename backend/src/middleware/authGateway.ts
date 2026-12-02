import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { logger } from '../utils/logger.js';

export interface DecodedToken {
  userId: string;
  email: string;
  tenantId: string;
  orgRole: 'admin' | 'developer' | 'auditor';
  iat?: number;
  exp?: number;
}

export async function authGatewayMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const apiKeyHeader = req.headers['x-api-key'] as string | undefined;

    let tenantId = '';
    let orgRole: 'admin' | 'developer' | 'auditor' = 'admin';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.substring(7).trim();
      const decoded = jwt.verify(token, config.jwtSecret) as DecodedToken;
      tenantId = decoded.tenantId;
      orgRole = decoded.orgRole || 'admin';
    } else if (apiKeyHeader) {
      // API Key authentication path
      const masterDb = dbPool.getMasterConnection();
      const TenantRegistry = getTenantRegistryModel(masterDb);
      const tenant = await TenantRegistry.findOne({ apiKey: apiKeyHeader }).lean();

      if (!tenant) {
        res.status(401).json({
          success: false,
          error: 'Invalid API Key provided.',
          correlationId: req.correlationId,
        });
        return;
      }

      tenantId = tenant.tenantId;
      orgRole = 'developer';
    } else {
      res.status(401).json({
        success: false,
        error: 'Missing Authorization header with Bearer JWT token or X-API-Key header.',
        correlationId: req.correlationId,
      });
      return;
    }

    if (!tenantId) {
      res.status(401).json({
        success: false,
        error: 'Tenant identity could not be resolved from credential.',
        correlationId: req.correlationId,
      });
      return;
    }

    // Provision or retrieve tenant-isolated database connection
    const tenantDb = await dbPool.getTenantConnection(tenantId);

    // Attach to Express Request
    req.tenantId = tenantId.toLowerCase();
    req.orgRole = orgRole;
    req.tenantDb = tenantDb;

    next();
  } catch (err) {
    logger.warn('AuthGateway verification rejected:', { error: (err as Error).message });
    res.status(401).json({
      success: false,
      error: 'Unauthorized: Invalid or expired token.',
      correlationId: req.correlationId,
    });
  }
}
