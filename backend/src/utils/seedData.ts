import { v4 as uuidv4 } from 'uuid';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { getWalletModel } from '../models/wallet.js';
import { getLedgerModel, ServiceCategory } from '../models/ledger.js';
import { getAuditLogModel } from '../models/auditLog.js';
import { CryptoService } from '../services/cryptoService.js';
import { config } from '../config/env.js';
import { logger } from './logger.js';

export async function seedDatabase(): Promise<void> {
  logger.info('Starting Multi-Tenant LedgerGuard database seeding...');

  await dbPool.initialize();
  const masterDb = dbPool.getMasterConnection();
  const TenantRegistry = getTenantRegistryModel(masterDb);

  const tenantsData = [
    {
      tenantId: 'company-a',
      name: 'AlphaScale Technologies (Company A)',
      plan: 'enterprise' as const,
      spendQuota: 10000.0,
      initialBalance: 4250.0,
    },
    {
      tenantId: 'company-b',
      name: 'BetaFlow Dynamics (Company B)',
      plan: 'growth' as const,
      spendQuota: 5000.0,
      initialBalance: 1850.0,
    },
  ];

  const categories: ServiceCategory[] = ['compute', 'storage', 'api_gateway', 'vector_search', 'inference'];
  const unitMap: Record<ServiceCategory, 'requests' | 'gb_hours' | 'token_units' | 'compute_core_hours'> = {
    compute: 'compute_core_hours',
    storage: 'gb_hours',
    api_gateway: 'requests',
    vector_search: 'requests',
    inference: 'token_units',
  };

  for (const t of tenantsData) {
    let tenant = await TenantRegistry.findOne({ tenantId: t.tenantId });

    if (!tenant) {
      const keys = CryptoService.generateRSAKeyPair(config.rsaKeySize);
      tenant = await TenantRegistry.create({
        tenantId: t.tenantId,
        name: t.name,
        plan: t.plan,
        status: 'active',
        apiKey: `lg_live_${t.tenantId.replace(/-/g, '_')}_${uuidv4().substring(0, 12)}`,
        rsaPublicKey: keys.publicKey,
        rsaPrivateKey: keys.privateKey,
        spendQuota: t.spendQuota,
      });
      logger.info(`Seeded TenantRegistry for: ${t.tenantId}`);
    }

    // Connect to isolated tenant DB
    const tenantDb = await dbPool.getTenantConnection(t.tenantId);
    const Wallet = getWalletModel(tenantDb);
    const Ledger = getLedgerModel(tenantDb);
    const AuditLog = getAuditLogModel(tenantDb);

    // Seed or update wallet
    let wallet = await Wallet.findOne({ tenantId: t.tenantId });
    if (!wallet) {
      wallet = await Wallet.create({
        tenantId: t.tenantId,
        balance: t.initialBalance,
        allocatedQuota: t.spendQuota,
        totalExpenditure: 0.0,
      });
    }

    const existingLedgerCount = await Ledger.countDocuments({ tenantId: t.tenantId });

    if (existingLedgerCount < 10) {
      logger.info(`Generating realistic 30-day historical ledger entries for [${t.tenantId}]...`);

      let runningBalance = t.initialBalance + 1200; // start higher to simulate historical deductions
      let cumulativeSpend = 0;

      // Seed 25 realistic transactions spanning past 30 days
      for (let i = 25; i >= 1; i--) {
        const daysAgo = Math.floor((i / 25) * 28);
        const eventDate = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000 - Math.random() * 36000000);

        const category = categories[Math.floor(Math.random() * categories.length)]!;
        const unitType = unitMap[category];
        const unitsConsumed = Number((Math.random() * 100 + 10).toFixed(2));
        const amount = Number((unitsConsumed * (category === 'inference' ? 0.04 : 0.08)).toFixed(2));

        const prevBal = runningBalance;
        runningBalance = Number((runningBalance - amount).toFixed(2));
        cumulativeSpend = Number((cumulativeSpend + amount).toFixed(2));

        const canonical = CryptoService.canonicalize({
          tenantId: t.tenantId,
          category,
          amount,
          timestamp: eventDate.getTime(),
        });
        const signature = CryptoService.signPayload(canonical, tenant.rsaPrivateKey);

        const eventId = `evt_${uuidv4().replace(/-/g, '')}`;
        const idempotencyKey = `seed_${t.tenantId}_${i}_${uuidv4().substring(0, 8)}`;

        await Ledger.create({
          eventId,
          idempotencyKey,
          tenantId: t.tenantId,
          serviceCategory: category,
          eventType: 'usage_charge',
          direction: 'debit',
          amount,
          unitsConsumed,
          unitType,
          previousBalance: prevBal,
          newBalance: runningBalance,
          status: 'committed',
          signature,
          signedTimestamp: eventDate.getTime(),
          correlationId: `corr_seed_${uuidv4().substring(0, 8)}`,
          metadata: {
            environment: 'production',
            clientSdk: 'ledgerguard-node-v1.4',
            region: 'us-east-1',
          },
          timestamp: eventDate,
        });

        // Add audit trail record
        await AuditLog.create({
          tenantId: t.tenantId,
          correlationId: `corr_seed_${uuidv4().substring(0, 8)}`,
          action: 'POST /api/ledger/charge',
          endpoint: '/api/ledger/charge',
          method: 'POST',
          statusCode: 200,
          ipAddress: '192.168.1.100',
          signatureVerified: true,
          signerPublicKeyThumbprint: CryptoService.calculateThumbprint(tenant.rsaPublicKey),
          details: { amount, serviceCategory: category, eventId },
          timestamp: eventDate,
        });
      }

      // Sync wallet balance
      wallet.balance = runningBalance;
      wallet.totalExpenditure = cumulativeSpend;
      await wallet.save();

      logger.info(`Completed ledger seeding for [${t.tenantId}]: 25 records generated.`);
    }
  }

  logger.info('Database seeding completed successfully.');
}

// Allow standalone script execution
if (process.argv[1]?.includes('seedData')) {
  seedDatabase()
    .then(() => {
      logger.info('Seed process finished.');
      process.exit(0);
    })
    .catch((err) => {
      logger.error('Seed process failed:', { error: err });
      process.exit(1);
    });
}
