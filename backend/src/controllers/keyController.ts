import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { CryptoService } from '../services/cryptoService.js';
import { config } from '../config/env.js';
import { logger } from '../utils/logger.js';

export class KeyController {
  /**
   * Retrieves active API Key, RSA Public Key, and thumbprint for current tenant
   */
  static async getKeyDetails(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);

    const tenant = await TenantRegistry.findOne({ tenantId }).lean();
    if (!tenant) {
      res.status(404).json({ success: false, error: 'Tenant record not found.' });
      return;
    }

    const thumbprint = CryptoService.calculateThumbprint(tenant.rsaPublicKey);

    res.json({
      success: true,
      keys: {
        tenantId: tenant.tenantId,
        apiKey: tenant.apiKey,
        rsaPublicKey: tenant.rsaPublicKey,
        rsaPrivateKey: tenant.rsaPrivateKey, // Available for download/sandbox inspection
        thumbprint,
        keyType: 'RSA-2048 Asymmetric Key Pair (SPKI / PKCS#8)',
        hashAlgorithm: 'SHA-256',
        createdAt: tenant.createdAt,
      },
      correlationId: req.correlationId,
    });
  }

  /**
   * Generates and rotates a fresh RSA-2048 key pair
   */
  static async rotateKeys(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);

    const newKeys = CryptoService.generateRSAKeyPair(config.rsaKeySize);

    const updated = await TenantRegistry.findOneAndUpdate(
      { tenantId },
      {
        rsaPublicKey: newKeys.publicKey,
        rsaPrivateKey: newKeys.privateKey,
        apiKey: `lg_live_${uuidv4().replace(/-/g, '')}`,
      },
      { new: true }
    );

    logger.info(`Rotated cryptographic keys for tenant: ${tenantId}`, {
      thumbprint: newKeys.thumbprint,
    });

    res.json({
      success: true,
      message: 'Cryptographic RSA-256 key pair successfully rotated.',
      keys: {
        tenantId,
        apiKey: updated?.apiKey,
        rsaPublicKey: newKeys.publicKey,
        rsaPrivateKey: newKeys.privateKey,
        thumbprint: newKeys.thumbprint,
      },
      correlationId: req.correlationId,
    });
  }
}
