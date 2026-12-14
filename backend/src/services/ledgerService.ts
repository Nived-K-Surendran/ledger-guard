import { Connection, ClientSession } from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import {
  getLedgerModel,
  ILedgerEntry,
  ServiceCategory,
  Direction,
  UnitType,
  EventType,
} from '../models/ledger.js';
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
  simulateFailure?: boolean;
}

export interface ChargeResult {
  success: boolean;
  isIdempotentReplay: boolean;
  ledgerEntry: ILedgerEntry;
  currentBalance: number;
  message: string;
}

interface HttpStatusError extends Error {
  statusCode?: number;
}

function createHttpError(message: string, statusCode: number): HttpStatusError {
  const err: HttpStatusError = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

export class LedgerService {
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
        ledgerEntry: existingEntry as unknown as ILedgerEntry,
        currentBalance: currentWallet ? currentWallet.balance : 0,
        message: 'Idempotent request detected. Previous transaction returned without modification.',
      };
    }

    const lockResource = `tenant:${tenantId}:wallet`;
    const lockHandle = await RedisLockService.acquireLock(lockResource, 7000);

    if (!lockHandle) {
      logger.warn('Concurrent write conflict: Unable to acquire wallet lock.', {
        tenantId,
        lockResource,
      });
      throw createHttpError(
        'Concurrent billing transaction in progress for this tenant. Please retry.',
        409,
      );
    }

    let session: ClientSession | null = null;

    try {
      session = await tenantDb.startSession();
      let transactionResult: ChargeResult | null = null;

      await session.withTransaction(async () => {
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

        let wallet: IWallet | null = await Wallet.findOne({ tenantId }).session(session);
        if (!wallet) {
          logger.info(`Initializing new wallet for tenant: ${tenantId}`);
          wallet = new Wallet({
            tenantId,
            balance: 1000.0,
            allocatedQuota: 5000.0,
            totalExpenditure: 0.0,
            version: 0,
          });
          await wallet.save({ session });
        }

        const previousBalance = wallet.balance;
        let newBalance = previousBalance;

        if (direction === 'debit') {
          if (wallet.balance < amount) {
            throw createHttpError(
              `Insufficient funds: Required $${amount.toFixed(2)}, Available balance $${wallet.balance.toFixed(2)}`,
              400,
            );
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

        if (simulateFailure) {
          logger.warn(
            'SIMULATING MID-FLIGHT TRANSACTION FAILURE (Network Timeout / Worker Crash). Aborting Transaction...',
          );
          SocketService.emitLedgerEvent(tenantId, 'ledger:rollback', {
            idempotencyKey,
            correlationId,
            amount,
            reason: 'Simulated Network Timeout / Crash Mid-Flight',
            timestamp: new Date().toISOString(),
          });

          throw createHttpError(
            'SIMULATED_TRANSACTION_FAILURE: Database aborted transaction. State rolled back cleanly.',
            500,
          );
        }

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
        throw createHttpError('Transaction execution produced empty outcome.', 500);
      }

      const finalResult: ChargeResult = transactionResult;

      try {
        const redis = getRedisClient();
        await redis.del(
          `analytics:${tenantId}:metrics`,
          `analytics:${tenantId}:spend`,
          `analytics:${tenantId}:categories`,
        );
      } catch (cacheErr) {
        logger.debug('Redis cache invalidation skipped/failed:', {
          error: getErrorMessage(cacheErr),
        });
      }

      SocketService.emitLedgerEvent(tenantId, 'ledger:updated', {
        type: 'TRANSACTION_COMMITTED',
        ledgerEntry: finalResult.ledgerEntry,
        balance: finalResult.currentBalance,
        timestamp: new Date().toISOString(),
      });

      return finalResult;
    } catch (error: unknown) {
      logger.error('Transaction failed and automatically rolled back by ACID boundary:', {
        tenantId,
        idempotencyKey,
        error: getErrorMessage(error),
      });
      throw error;
    } finally {
      if (session) {
        await session.endSession();
      }
      await RedisLockService.releaseLock(lockHandle);
    }
  }

  static async topupWallet(
    tenantId: string,
    tenantDb: Connection,
    amount: number,
    correlationId: string,
  ): Promise<IWallet> {
    const lockResource = `tenant:${tenantId}:wallet`;
    const lockHandle = await RedisLockService.acquireLock(lockResource, 7000);

    if (!lockHandle) {
      throw createHttpError(
        'Concurrent wallet update in progress for this tenant. Please retry.',
        409,
      );
    }

    const Wallet = getWalletModel(tenantDb);
    const Ledger = getLedgerModel(tenantDb);
    let session: ClientSession | null = null;

    try {
      session = await tenantDb.startSession();
      let updatedWallet: IWallet | null = null;

      await session.withTransaction(async () => {
        let wallet = await Wallet.findOne({ tenantId }).session(session);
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
        wallet.balance = Number((prev + amount).toFixed(4));
        wallet.version += 1;
        await wallet.save({ session });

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

        await entry.save({ session });
        updatedWallet = wallet;
      });

      if (!updatedWallet) {
        throw createHttpError('Wallet top-up did not complete.', 500);
      }

      const finalWallet: IWallet = updatedWallet;

      try {
        const redis = getRedisClient();
        await redis.del(
          `analytics:${tenantId}:metrics`,
          `analytics:${tenantId}:spend`,
          `analytics:${tenantId}:categories`,
        );
      } catch (cacheErr) {
        logger.debug('Redis cache invalidation skipped/failed:', {
          error: getErrorMessage(cacheErr),
        });
      }

      SocketService.emitLedgerEvent(tenantId, 'wallet:updated', {
        tenantId,
        balance: finalWallet.balance,
        allocatedQuota: finalWallet.allocatedQuota,
      });

      return finalWallet;
    } finally {
      if (session) {
        await session.endSession();
      }
      await RedisLockService.releaseLock(lockHandle);
    }
  }
}