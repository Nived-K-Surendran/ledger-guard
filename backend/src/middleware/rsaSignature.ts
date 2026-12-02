import { Request, Response, NextFunction } from 'express';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { CryptoService } from '../services/cryptoService.js';
import { getRedisClient } from '../config/redisClient.js';
import { logger } from '../utils/logger.js';

const REPLAY_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export async function rsaSignatureMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const signatureHeader = req.headers['x-signature'] as string | undefined;
  const timestampHeader = req.headers['x-signed-timestamp'] as string | undefined;
  const nonceHeader = req.headers['x-nonce'] as string | undefined;

  if (!req.tenantId) {
    res.status(401).json({
      success: false,
      error: 'Cannot verify signature without resolved tenant identity.',
      correlationId: req.correlationId,
    });
    return;
  }

  // 1. Mandatory RSA-256 signature presence check
  if (!signatureHeader || !timestampHeader) {
    res.status(403).json({
      success: false,
      error: 'Missing required cryptographic headers: X-Signature and X-Signed-Timestamp are mandatory.',
      correlationId: req.correlationId,
    });
    return;
  }

  // 2. Replay-Attack Prevention: Timestamp Drift Verification
  const signedTimestamp = Number(timestampHeader);
  if (isNaN(signedTimestamp)) {
    res.status(403).json({
      success: false,
      error: 'Invalid X-Signed-Timestamp format.',
      correlationId: req.correlationId,
    });
    return;
  }

  const now = Date.now();
  const timeDifference = Math.abs(now - signedTimestamp);
  if (timeDifference > REPLAY_WINDOW_MS) {
    logger.warn('Replay attack or clock skew detected:', {
      timeDifferenceMs: timeDifference,
      signedTimestamp,
      serverTime: now,
      tenantId: req.tenantId,
    });
    res.status(403).json({
      success: false,
      error: 'Request timestamp is outside the acceptable 5-minute replay window.',
      correlationId: req.correlationId,
    });
    return;
  }

  // 3. Replay-Attack Prevention: Redis Nonce Tracking
  if (nonceHeader) {
    const redis = getRedisClient();
    const nonceKey = `nonce:${req.tenantId}:${nonceHeader}`;
    const result = await redis.set(nonceKey, '1', 'EX', 600, 'NX');
    if (!result) {
      logger.warn('Duplicate nonce detected - Potential replay attack blocked:', {
        nonce: nonceHeader,
        tenantId: req.tenantId,
      });
      res.status(403).json({
        success: false,
        error: 'Cryptographic replay attack detected: Nonce has already been consumed.',
        correlationId: req.correlationId,
      });
      return;
    }
  }

  // 4. Retrieve Tenant's Registered RSA Public Key
  const masterDb = dbPool.getMasterConnection();
  const TenantRegistry = getTenantRegistryModel(masterDb);
  const tenant = await TenantRegistry.findOne({ tenantId: req.tenantId }).lean();

  if (!tenant || !tenant.rsaPublicKey) {
    res.status(403).json({
      success: false,
      error: 'No active RSA public key registered for tenant.',
      correlationId: req.correlationId,
    });
    return;
  }

  // 5. Canonicalize incoming payload and verify RSA-256 signature
  const canonicalData = CryptoService.canonicalize({
    body: req.body,
    signedTimestamp,
  });

  const isValid = CryptoService.verifySignature(canonicalData, signatureHeader, tenant.rsaPublicKey);

  if (!isValid) {
    logger.warn('Cryptographic RSA-256 verification failed! Payload tampered or signature invalid.', {
      tenantId: req.tenantId,
      correlationId: req.correlationId,
    });
    res.status(403).json({
      success: false,
      error: 'Cryptographic verification failed: Invalid RSA-256 signature. Tampered payload detected.',
      correlationId: req.correlationId,
    });
    return;
  }

  req.verifiedPublicKey = CryptoService.calculateThumbprint(tenant.rsaPublicKey);
  logger.info('RSA-256 signature successfully verified.', {
    tenantId: req.tenantId,
    thumbprint: req.verifiedPublicKey,
  });

  next();
}
