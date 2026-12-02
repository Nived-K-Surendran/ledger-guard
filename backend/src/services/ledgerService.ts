import { Connection, ClientSession } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { getLedgerModel, ILedgerEntry, ServiceCategory, Direction, UnitType, EventType } from '../models/ledger.js';
import { getWalletModel, IWallet } from '../models/wallet.js';
import { RedisLockService } from './redisLock.js';
import { SocketService } from './socketService.js';
import { getRedisClient } from '../config/redisClient.js';
import { logger } from '../utils/logger.js';

export interface ChargeRequestParams {
  tenantId: string;
  tenantDb: Connection;
  idempotencyKey: string;
  serviceCategory: ServiceCategory;
  eventType?: EventType;
  direction?: Direction;
  amount: number;
  unitsConsumed: number;
  unitType: UnitType;
  signature: string;
  signedTimestamp: number;
  correlationId: string;
  metadata?: Record<string, unknown>;
  simulateFailure?: boolean; // For testing mid-flight failure injection
}

export interface ChargeResult {
  success: boolean;
  isIdempotentReplay: boolean;
  ledgerEntry: ILedgerEntry;
  currentBalance: number;
  message: string;
}

export class LedgerService {
  /**
   * Processes a billing charge or credit with complete ACID multi-document transaction isolation,
   * Redis distributed locking, and strict idempotency verification.
   */
  static async processTransaction(params: ChargeRequestParams): Promise<ChargeResult> {
    const {
      tenantId,
      tenantDb,
      idempotencyKey,
      serviceCategory,
      eventType = 'usage_charge',
      direction = 'debit',
      amount,
      unitsConsumed,
      unitType,
      signature,
      signedTimestamp,
      correlationId,
      metadata = {},
      simulateFailure = false,
    } = params;

    const Ledger = getLedgerModel(tenantDb);
    const Wallet = getWalletModel(tenantDb);

    // 1. First-tier Fast Idempotency Check in DB & Redis
    const existingEntry = await Ledger.findOne({ idempotencyKey }).lean();
    if (existingEntry) {
      logger.info('Idempotency match found in database. Returning existing committed transaction.', {
        idempotencyKey,
        eventId: existingEntry.eventId,
        tenantId,
      });

      const currentWallet = await Wallet.findOne({ tenantId });
      return {
        success: true,
        isIdempotentReplay: true,
        ledgerEntry: (existingEntry as unknown) as ILedgerEntry,
        currentBalance: currentWallet ? currentWallet.balance : 0,
        message: 'Idempotent request detected. Previous transaction returned without modification.',
      };
    }

    // 2. Acquire Redis Distributed Lock on the tenant's wallet resource
    const lockResource = `tenant:${tenantId}:wallet`;
    const lockHandle = await RedisLockService.acquireLock(lockResource, 7000);

    if (!lockHandle) {
      logger.warn('Concurrent write conflict: Unable to acquire wallet lock.', { tenantId, lockResource });
      const conflictError = new Error('Concurrent billing transaction in progress for this tenant. Please retry.');
      (conflictError as unknown as { statusCode: number }).statusCode = 409;
      throw conflictError;
    }

    let session: ClientSession | null = null;

    try {
      // 3. Initiate MongoDB Client Session for ACID Transaction
      session = await tenantDb.startSession();

      let transactionResult: ChargeResult | null = null;

      await session.withTransaction(async () => {
        // Double-check idempotency inside the ACID transaction snapshot
        const inTxExisting = await Ledger.findOne({ idempotencyKey }).session(session);
        if (inTxExisting) {
          const w = await Wallet.findOne({ tenantId }).session(session);
          transactionResult = {
            success: true,
            isIdempotentReplay: true,
            ledgerEntry: inTxExisting,
            currentBalance: w ? w.balance : 0,
            message: 'Idempotent transaction replayed safely inside ACID boundary.',
          };
          return;
        }

        // Fetch or initialize Wallet inside session
        let wallet: IWallet | null = await Wallet.findOne({ tenantId }).session(session);
        if (!wallet) {
          logger.info(`Initializing new wallet for tenant: ${tenantId}`);
          wallet = new Wallet({
            tenantId,
            balance: 1000.0, // Default initial budget
            allocatedQuota: 5000.0,
            totalExpenditure: 0.0,
            version: 0,
          });
          await wallet.save({ session });
        }

        const previousBalance = wallet.balance;

        // Perform balance calculation
        let newBalance = previousBalance;
        if (direction === 'debit') {
          if (wallet.balance < amount) {
            const insufficientErr = new Error(
              `Insufficient funds: Required $${amount.toFixed(2)}, Available balance $${wallet.balance.toFixed(2)}`
            );
            (insufficientErr as unknown as { statusCode: number }).statusCode = 400;
            throw insufficientErr;
          }
          newBalance = Number((previousBalance - amount).toFixed(4));
          wallet.balance = newBalance;
          wallet.totalExpenditure = Number((wallet.totalExpenditure + amount).toFixed(4));
        } else {
          newBalance = Number((previousBalance + amount).toFixed(4));
          wallet.balance = newBalance;
        }

        wallet.version += 1;
        await wallet.save({ session });

        // Simulate Mid-Flight Failure Injection if requested (demonstrates automatic rollback)
        if (simulateFailure) {
          logger.warn('SIMULATING MID-FLIGHT TRANSACTION FAILURE (Network Timeout / Worker Crash). Aborting Transaction...');
          // Notify connected frontend about the simulated rollback event
          SocketService.emitLedgerEvent(tenantId, 'ledger:rollback', {
            idempotencyKey,
            correlationId,
            amount,
            reason: 'Simulated Network Timeout / Crash Mid-Flight',
            timestamp: new Date().toISOString(),
          });

          const simError = new Error('SIMULATED_TRANSACTION_FAILURE: Database aborted transaction. State rolled back cleanly.');
          (simError as unknown as { statusCode: number }).statusCode = 500;
          throw simError;
        }

        // Generate unique immutable ledger entry
        const eventId = `evt_${uuidv4().replace(/-/g, '')}`;
        const newEntry = new Ledger({
          eventId,
          idempotencyKey,
          tenantId,
          serviceCategory,
          eventType,
          direction,
          amount,
          unitsConsumed,
          unitType,
          previousBalance,
          newBalance,
          status: 'committed',
          signature,
          signedTimestamp,
          correlationId,
          metadata,
          timestamp: new Date(),
        });

        await newEntry.save({ session });

        transactionResult = {
          success: true,
          isIdempotentReplay: false,
          ledgerEntry: newEntry,
          currentBalance: newBalance,
          message: 'ACID transaction committed successfully.',
        };
      });

      if (!transactionResult) {
        throw new Error('Transaction execution produced empty outcome.');
      }

      const finalResult: ChargeResult = transactionResult;

      // 4. Invalidate Redis Analytics Cache for this tenant
      try {
        const redis = getRedisClient();
        await redis.del(`analytics:${tenantId}:metrics`, `analytics:${tenantId}:spend`, `analytics:${tenantId}:categories`);
      } catch (cacheErr) {
        logger.debug('Redis cache invalidation skipped/failed:', { cacheErr });
      }

      // 5. Emit real-time WebSocket update to connected tenant clients
      SocketService.emitLedgerEvent(tenantId, 'ledger:updated', {
        type: 'TRANSACTION_COMMITTED',
        ledgerEntry: finalResult.ledgerEntry,
        balance: finalResult.currentBalance,
        timestamp: new Date().toISOString(),
      });

      return finalResult;
    } catch (error) {
      logger.error('Transaction failed and automatically rolled back by ACID boundary:', {
        tenantId,
        idempotencyKey,
        error: (error as Error).message,
      });
      throw error;
    } finally {
      if (session) {
        await session.endSession();
      }
      // Release distributed lock
      await RedisLockService.releaseLock(lockHandle);
    }
  }

  /**
   * Top up wallet credit
   */
  static async topupWallet(tenantId: string, tenantDb: Connection, amount: number, correlationId: string): Promise<IWallet> {
    const Wallet = getWalletModel(tenantDb);
    const Ledger = getLedgerModel(tenantDb);

    let wallet = await Wallet.findOne({ tenantId });
    if (!wallet) {
      wallet = new Wallet({
        tenantId,
        balance: 1000.0,
        allocatedQuota: 5000.0,
        totalExpenditure: 0.0,
        version: 0,
      });
    }

    const prev = wallet.balance;
    wallet.balance += amount;
    wallet.version += 1;
    await wallet.save();

    const entry = new Ledger({
      eventId: `evt_${uuidv4().replace(/-/g, '')}`,
      idempotencyKey: `topup_${uuidv4()}`,
      tenantId,
      serviceCategory: 'api_gateway',
      eventType: 'credit_topup',
      direction: 'credit',
      amount,
      unitsConsumed: 1,
      unitType: 'requests',
      previousBalance: prev,
      newBalance: wallet.balance,
      status: 'committed',
      signature: 'SYSTEM_INTERNAL_TOPUP',
      signedTimestamp: Date.now(),
      correlationId,
      metadata: { note: 'Manual credit top-up' },
      timestamp: new Date(),
    });

    await entry.save();

    SocketService.emitLedgerEvent(tenantId, 'wallet:updated', {
      tenantId,
      balance: wallet.balance,
      allocatedQuota: wallet.allocatedQuota,
    });

    return wallet;
  }
}
