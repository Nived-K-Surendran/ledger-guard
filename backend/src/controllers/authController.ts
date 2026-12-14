import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { getServerPublicKey, signBillingPayload } from '../middleware/rsaSignature.js';

export const loginTenant = (req: Request, res: Response): void => {
  const { tenantId } = req.body as { tenantId?: string };

  if (!tenantId || typeof tenantId !== 'string' || !tenantId.trim()) {
    res.status(400).json({ status: 'error', message: 'tenantId is required' });
    return;
  }

  const normalized = tenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const token = jwt.sign({ tenantId: normalized, role: 'admin' }, config.jwtSecret, {
    expiresIn: '4h',
  });

  res.json({
    status: 'success',
    tenantId: normalized,
    database: `ledgerguard_${normalized}`,
    token,
  });
};

export const getPublicKey = (_req: Request, res: Response): void => {
  res.json({
    status: 'success',
    algorithm: 'RSA-SHA256',
    publicKey: getServerPublicKey(),
  });
};

export const signTestPayload = (req: Request, res: Response): void => {
  const timestamp = Date.now();
  const signature = signBillingPayload(timestamp, req.body);
  res.json({
    status: 'success',
    timestamp,
    signature,
  });
};