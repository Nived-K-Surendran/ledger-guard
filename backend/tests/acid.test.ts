import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { dbPool } from '../src/config/dbPool.js';
import { LedgerService } from '../src/services/ledgerService.js';
import { getLedgerModel } from '../src/models/ledger.js';
import { getWalletModel } from '../src/models/wallet.js';
import { v4 as uuidv4 } from 'uuid';

describe('ACID Multi-Document Transactions & Idempotency Suite', () => {
  const tenantId = 'test-acid-corp';

  beforeAll(async () => {
    await dbPool.initialize();
  });

  afterAll(async () => {
    await dbPool.shutdown();
  });

  it('guarantees atomic commit: wallet balance deduction + ledger record creation', async () => {
    const conn = await dbPool.getTenantConnection(tenantId);
    const Wallet = getWalletModel(conn);
    const Ledger = getLedgerModel(conn);

    // Initialize clean wallet
    await Wallet.deleteMany({});
    await Ledger.deleteMany({});
    const initialWallet = await Wallet.create({
      tenantId,
      balance: 500.0,
      allocatedQuota: 2000.0,
      totalExpenditure: 0.0,
    });

    const idempKey = `idemp_commit_${uuidv4()}`;
    const chargeAmount = 75.0;

    const result = await LedgerService.processTransaction({
      tenantId,
      tenantDb: conn,
      idempotencyKey: idempKey,
      serviceCategory: 'inference',
      amount: chargeAmount,
      unitsConsumed: 500,
      unitType: 'token_units',
      signature: 'TEST_VALID_SIG',
      signedTimestamp: Date.now(),
      correlationId: `corr_${uuidv4()}`,
    });

    expect(result.success).toBe(true);
    expect(result.isIdempotentReplay).toBe(false);
    expect(result.currentBalance).toBe(425.0);

    const updatedWallet = await Wallet.findOne({ tenantId });
    expect(updatedWallet?.balance).toBe(425.0);
    expect(updatedWallet?.totalExpenditure).toBe(75.0);

    const savedLedger = await Ledger.findOne({ idempotencyKey: idempKey });
    expect(savedLedger).toBeDefined();
    expect(savedLedger?.amount).toBe(75.0);
    expect(savedLedger?.status).toBe('committed');
  });

  it('guarantees automatic ACID rollback on mid-flight failure (zero phantom deduction)', async () => {
    const conn = await dbPool.getTenantConnection(tenantId);
    const Wallet = getWalletModel(conn);
    const Ledger = getLedgerModel(conn);

    const walletBefore = await Wallet.findOne({ tenantId });
    const balanceBefore = walletBefore!.balance;
    const ledgerCountBefore = await Ledger.countDocuments();

    const failureIdempKey = `idemp_fail_${uuidv4()}`;

    // Execute with simulateFailure = true
    await expect(
      LedgerService.processTransaction({
        tenantId,
        tenantDb: conn,
        idempotencyKey: failureIdempKey,
        serviceCategory: 'storage',
        amount: 150.0,
        unitsConsumed: 200,
        unitType: 'gb_hours',
        signature: 'TEST_SIG',
        signedTimestamp: Date.now(),
        correlationId: `corr_fail_${uuidv4()}`,
        simulateFailure: true,
      })
    ).rejects.toThrow('SIMULATED_TRANSACTION_FAILURE');

    // Verify state was completely rolled back: balance unchanged, no ledger entry
    const walletAfter = await Wallet.findOne({ tenantId });
    expect(walletAfter?.balance).toBe(balanceBefore);

    const ledgerCountAfter = await Ledger.countDocuments();
    expect(ledgerCountAfter).toBe(ledgerCountBefore);

    const phantomCheck = await Ledger.findOne({ idempotencyKey: failureIdempKey });
    expect(phantomCheck).toBeNull();
  });

  it('guarantees idempotency: repeated request returns existing entry with zero double-charge', async () => {
    const conn = await dbPool.getTenantConnection(tenantId);
    const Wallet = getWalletModel(conn);

    const walletBefore = await Wallet.findOne({ tenantId });
    const balanceBefore = walletBefore!.balance;

    const idempKey = `idemp_repeat_${uuidv4()}`;

    // First call
    const firstResult = await LedgerService.processTransaction({
      tenantId,
      tenantDb: conn,
      idempotencyKey: idempKey,
      serviceCategory: 'api_gateway',
      amount: 30.0,
      unitsConsumed: 100,
      unitType: 'requests',
      signature: 'TEST_SIG',
      signedTimestamp: Date.now(),
      correlationId: `corr_first_${uuidv4()}`,
    });

    expect(firstResult.isIdempotentReplay).toBe(false);
    expect(firstResult.currentBalance).toBe(balanceBefore - 30.0);

    // Second call with same idempotency key (simulating network retry or double-click)
    const secondResult = await LedgerService.processTransaction({
      tenantId,
      tenantDb: conn,
      idempotencyKey: idempKey,
      serviceCategory: 'api_gateway',
      amount: 30.0,
      unitsConsumed: 100,
      unitType: 'requests',
      signature: 'TEST_SIG',
      signedTimestamp: Date.now(),
      correlationId: `corr_second_${uuidv4()}`,
    });

    expect(secondResult.isIdempotentReplay).toBe(true);
    expect(secondResult.currentBalance).toBe(balanceBefore - 30.0);

    // Verify wallet was only debited ONCE
    const finalWallet = await Wallet.findOne({ tenantId });
    expect(finalWallet?.balance).toBe(balanceBefore - 30.0);
  });
});
