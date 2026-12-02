import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config/env.js';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { getWalletModel } from '../models/wallet.js';
import { CryptoService } from '../services/cryptoService.js';
import { logger } from '../utils/logger.js';

export class AuthController {
  /**
   * Enterprise mock login / tenant selector
   */
  static async login(req: Request, res: Response): Promise<void> {
    const { tenantId, email } = req.body;

    if (!tenantId) {
      res.status(400).json({
        success: false,
        error: 'Tenant ID is required.',
        correlationId: req.correlationId,
      });
      return;
    }

    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const normalizedTenant = tenantId.trim().toLowerCase();

    let tenant = await TenantRegistry.findOne({ tenantId: normalizedTenant });

    // If tenant does not exist yet (e.g. initial demo boot), auto-provision
    if (!tenant) {
      const keys = CryptoService.generateRSAKeyPair(config.rsaKeySize);
      tenant = await TenantRegistry.create({
        tenantId: normalizedTenant,
        name: normalizedTenant.toUpperCase() + ' Corp',
        plan: 'enterprise',
        status: 'active',
        apiKey: `lg_live_${uuidv4().replace(/-/g, '')}`,
        rsaPublicKey: keys.publicKey,
        rsaPrivateKey: keys.privateKey,
        spendQuota: 10000,
      });

      // Also initialize tenant wallet in tenant's isolated DB
      const tenantDb = await dbPool.getTenantConnection(normalizedTenant);
      const Wallet = getWalletModel(tenantDb);
      await Wallet.findOneAndUpdate(
        { tenantId: normalizedTenant },
        {
          tenantId: normalizedTenant,
          balance: 2500.0,
          allocatedQuota: 10000.0,
          totalExpenditure: 0.0,
        },
        { upsert: true, new: true }
      );
    }

    // Generate JWT
    const token = jwt.sign(
      {
        tenantId: tenant.tenantId,
        orgRole: 'admin',
        email: email || `admin@${tenant.tenantId}.io`,
        name: `${tenant.name} Admin`,
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn } as jwt.SignOptions
    );

    res.json({
      success: true,
      token,
      tenant: {
        tenantId: tenant.tenantId,
        name: tenant.name,
        plan: tenant.plan,
        apiKey: tenant.apiKey,
        rsaPublicKey: tenant.rsaPublicKey,
        rsaPrivateKey: tenant.rsaPrivateKey, // Returned for sandbox convenience and developer key manager
      },
      user: {
        email: email || `admin@${tenant.tenantId}.io`,
        name: `${tenant.name} Administrator`,
        orgRole: 'admin',
      },
      correlationId: req.correlationId,
    });
  }

  /**
   * Register a new Tenant Cluster
   */
  static async registerTenant(req: Request, res: Response): Promise<void> {
    const { tenantId, name, plan = 'growth' } = req.body;

    if (!tenantId || !name) {
      res.status(400).json({
        success: false,
        error: 'Both tenantId and name are required.',
        correlationId: req.correlationId,
      });
      return;
    }

    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const normalized = tenantId.trim().toLowerCase();

    const existing = await TenantRegistry.findOne({ tenantId: normalized });
    if (existing) {
      res.status(409).json({
        success: false,
        error: `Tenant cluster [${normalized}] already exists.`,
        correlationId: req.correlationId,
      });
      return;
    }

    // Generate dedicated RSA-2048 key pair
    const keys = CryptoService.generateRSAKeyPair(config.rsaKeySize);
    const apiKey = `lg_live_${uuidv4().replace(/-/g, '')}`;

    const newTenant = await TenantRegistry.create({
      tenantId: normalized,
      name,
      plan,
      status: 'active',
      apiKey,
      rsaPublicKey: keys.publicKey,
      rsaPrivateKey: keys.privateKey,
      spendQuota: plan === 'enterprise' ? 15000 : 5000,
    });

    // Provision isolated tenant database and initialize wallet
    const tenantDb = await dbPool.getTenantConnection(normalized);
    const Wallet = getWalletModel(tenantDb);
    await Wallet.create({
      tenantId: normalized,
      balance: 1000.0,
      allocatedQuota: newTenant.spendQuota,
      totalExpenditure: 0.0,
    });

    logger.info(`Successfully registered and provisioned tenant cluster: [ledgerguard_${normalized}]`);

    res.status(201).json({
      success: true,
      message: 'Tenant cluster provisioned with isolated database and RSA-256 keys.',
      tenant: {
        tenantId: newTenant.tenantId,
        name: newTenant.name,
        plan: newTenant.plan,
        apiKey: newTenant.apiKey,
        rsaPublicKey: newTenant.rsaPublicKey,
        rsaPrivateKey: newTenant.rsaPrivateKey,
      },
      correlationId: req.correlationId,
    });
  }

  /**
   * Lists all registered tenant clusters for the portal switcher
   */
  static async listTenants(req: Request, res: Response): Promise<void> {
    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const tenants = await TenantRegistry.find({}, { rsaPrivateKey: 0 }).lean();

    res.json({
      success: true,
      tenants,
      correlationId: req.correlationId,
    });
  }

  /**
   * Retrieves profile of current tenant
   */
  static async getProfile(req: Request, res: Response): Promise<void> {
    if (!req.tenantId || !req.tenantDb) {
      res.status(400).json({ success: false, error: 'Tenant context missing.' });
      return;
    }

    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const tenant = await TenantRegistry.findOne({ tenantId: req.tenantId }).lean();
    const Wallet = getWalletModel(req.tenantDb);
    const wallet = await Wallet.findOne({ tenantId: req.tenantId }).lean();

    res.json({
      success: true,
      tenant,
      wallet,
      correlationId: req.correlationId,
    });
  }
}
