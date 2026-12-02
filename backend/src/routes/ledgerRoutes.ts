import { Router } from 'express';
import { LedgerController } from '../controllers/ledgerController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';
import { idempotencyMiddleware } from '../middleware/idempotency.js';
import { rsaSignatureMiddleware } from '../middleware/rsaSignature.js';
import { tenantRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Fully locked cryptographic billing endpoint (requires RSA-256 x-signature, idempotency, rate-limiting)
router.post(
  '/charge',
  authGatewayMiddleware,
  tenantRateLimiter,
  idempotencyMiddleware,
  rsaSignatureMiddleware,
  LedgerController.charge
);

// Portal/Sandbox charge endpoint: auto-verifies or signs via portal credentials for easy interactive simulation
router.post(
  '/charge-direct',
  authGatewayMiddleware,
  tenantRateLimiter,
  idempotencyMiddleware,
  LedgerController.charge
);

// Failure injection simulation endpoint: triggers mid-flight crash and verified ACID rollback
router.post(
  '/simulate-rollback',
  authGatewayMiddleware,
  idempotencyMiddleware,
  LedgerController.simulateRollback
);

router.get('/entries', authGatewayMiddleware, LedgerController.getLedgerEntries);
router.get('/wallet', authGatewayMiddleware, LedgerController.getWallet);
router.post('/topup', authGatewayMiddleware, LedgerController.topup);

export default router;
