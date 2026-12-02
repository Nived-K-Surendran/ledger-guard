import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { LedgerService } from '../services/ledgerService.js';
import { getLedgerModel } from '../models/ledger.js';
import { getWalletModel } from '../models/wallet.js';
import { CryptoService } from '../services/cryptoService.js';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { logger } from '../utils/logger.js';

export class LedgerController {
  /**
   * Processes a real-time cryptographic billing charge with ACID isolation
   */
  static async charge(req: Request, res: Response): Promise<void> {
    const {
      serviceCategory = 'api_gateway',
      eventType = 'usage_charge',
      direction = 'debit',
      amount = 1.5,
      unitsConsumed = 10,
      unitType = 'requests',
      metadata = {},
      simulateFailure = false,
    } = req.body;

    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const idempotencyKey = (req.idempotencyKey || req.headers['x-idempotency-key'] as string) || `idemp_${uuidv4()}`;
    const correlationId = req.correlationId || uuidv4();

    // Check if signature was passed in header, or compute/verify from tenant registry
    let signature = req.headers['x-signature'] as string | undefined;
    let signedTimestamp = Number(req.headers['x-signed-timestamp']) || Date.now();

    if (!signature) {
      // In dashboard simulation mode, retrieve tenant private key to auto-sign payload
      const masterDb = dbPool.getMasterConnection();
      const TenantRegistry = getTenantRegistryModel(masterDb);
      const tenant = await TenantRegistry.findOne({ tenantId }).lean();

      if (tenant && tenant.rsaPrivateKey) {
        signedTimestamp = Date.now();
        const canonical = CryptoService.canonicalize({
          body: req.body,
          signedTimestamp,
        });
        signature = CryptoService.signPayload(canonical, tenant.rsaPrivateKey);
      } else {
        signature = 'DEV_MOCK_FALLBACK_SIGNATURE';
      }
    }

    try {
      const result = await LedgerService.processTransaction({
        tenantId,
        tenantDb,
        idempotencyKey,
        serviceCategory,
        eventType,
        direction,
        amount: Number(amount),
        unitsConsumed: Number(unitsConsumed),
        unitType,
        signature,
        signedTimestamp,
        correlationId,
        metadata,
        simulateFailure: Boolean(simulateFailure),
      });

      res.status(200).json({
        success: true,
        message: result.message,
        isIdempotentReplay: result.isIdempotentReplay,
        currentBalance: result.currentBalance,
        ledgerEntry: result.ledgerEntry,
        correlationId,
      });
    } catch (err: unknown) {
      const errorObj = err as { statusCode?: number; message?: string };
      const status = errorObj.statusCode || 500;
      logger.error('Charge endpoint rejected:', { error: errorObj.message, tenantId, idempotencyKey });

      res.status(status).json({
        success: false,
        error: errorObj.message || 'Billing transaction failed.',
        correlationId,
        rolledBack: true,
      });
    }
  }

  /**
   * Explicit endpoint for testing mid-flight network crash and ACID rollback
   */
  static async simulateRollback(req: Request, res: Response): Promise<void> {
    req.body.simulateFailure = true;
    return LedgerController.charge(req, res);
  }

  /**
   * Retrieves paginated billing ledger history with filter controls
   */
  static async getLedgerEntries(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const Ledger = getLedgerModel(tenantDb);

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const query: Record<string, unknown> = { tenantId };

    if (req.query.serviceCategory) {
      query.serviceCategory = req.query.serviceCategory;
    }
    if (req.query.status) {
      query.status = req.query.status;
    }
    if (req.query.direction) {
      query.direction = req.query.direction;
    }
    if (req.query.search) {
      const searchStr = String(req.query.search).trim();
      query.$or = [
        { eventId: { $regex: searchStr, $options: 'i' } },
        { idempotencyKey: { $regex: searchStr, $options: 'i' } },
        { correlationId: { $regex: searchStr, $options: 'i' } },
      ];
    }

    const [entries, totalCount] = await Promise.all([
      Ledger.find(query).sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
      Ledger.countDocuments(query),
    ]);

    res.json({
      success: true,
      entries,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      correlationId: req.correlationId,
    });
  }

  /**
   * Returns current wallet state
   */
  static async getWallet(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const Wallet = getWalletModel(tenantDb);

    let wallet = await Wallet.findOne({ tenantId });
    if (!wallet) {
      wallet = await Wallet.create({
        tenantId,
        balance: 1000.0,
        allocatedQuota: 5000.0,
        totalExpenditure: 0.0,
      });
    }

    res.json({
      success: true,
      wallet,
      correlationId: req.correlationId,
    });
  }

  /**
   * Top up tenant credits
   */
  static async topup(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const amount = Number(req.body.amount) || 100;
    const correlationId = req.correlationId || uuidv4();

    const wallet = await LedgerService.topupWallet(tenantId, tenantDb, amount, correlationId);

    res.json({
      success: true,
      message: `Successfully credited $${amount.toFixed(2)} to tenant wallet.`,
      wallet,
      correlationId,
    });
  }
}
