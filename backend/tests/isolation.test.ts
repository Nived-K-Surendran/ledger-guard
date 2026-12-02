import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { dbPool } from '../src/config/dbPool.js';
import { getLedgerModel } from '../src/models/ledger.js';
import { getWalletModel } from '../src/models/wallet.js';
import { LedgerService } from '../src/services/ledgerService.js';
import { v4 as uuidv4 } from 'uuid';

describe('Tenant Database Isolation Suite (Zero-Knowledge Runtime Boundary)', () => {
  beforeAll(async () => {
    await dbPool.initialize();
  });

  afterAll(async () => {
    await dbPool.shutdown();
  });

  it('proves Tenant A and Tenant B write to distinct isolated MongoDB databases', async () => {
    const tenantA = 'test-company-alpha';
    const tenantB = 'test-company-beta';

    const connA = await dbPool.getTenantConnection(tenantA);
    const connB = await dbPool.getTenantConnection(tenantB);

    // Verify distinct connection db names
    expect(connA.name).toBe(`ledgerguard_${tenantA}`);
    expect(connB.name).toBe(`ledgerguard_${tenantB}`);
    expect(connA.name).not.toBe(connB.name);

    // Create a transaction in Tenant A's isolated database
    const eventIdA = `evt_${uuidv4().replace(/-/g, '')}`;
    const idempKeyA = `idemp_iso_${uuidv4()}`;

    await LedgerService.processTransaction({
      tenantId: tenantA,
      tenantDb: connA,
      idempotencyKey: idempKeyA,
      serviceCategory: 'compute',
      amount: 45.0,
      unitsConsumed: 10,
      unitType: 'compute_core_hours',
      signature: 'TEST_SIG_ALPHA',
      signedTimestamp: Date.now(),
      correlationId: `corr_iso_${uuidv4()}`,
    });

    // Check Tenant A ledger
    const LedgerA = getLedgerModel(connA);
    const entryInA = await LedgerA.findOne({ idempotencyKey: idempKeyA });
    expect(entryInA).toBeDefined();
    expect(entryInA?.tenantId).toBe(tenantA);

    // Check Tenant B ledger - MUST BE ABSOLUTELY ZERO (Zero cross-tenant leakage)
    const LedgerB = getLedgerModel(connB);
    const leakCheck = await LedgerB.findOne({ idempotencyKey: idempKeyA });
    expect(leakCheck).toBeNull();

    const countInB = await LedgerB.countDocuments();
    expect(countInB).toBe(0);

    // Verify isolated wallets
    const WalletA = getWalletModel(connA);
    const WalletB = getWalletModel(connB);

    const walletA = await WalletA.findOne({ tenantId: tenantA });
    const walletB = await WalletB.findOne({ tenantId: tenantA }); // Query Tenant A in DB B

    expect(walletA).toBeDefined();
    expect(walletB).toBeNull(); // Tenant A cannot exist in Tenant B's DB
  });
});
