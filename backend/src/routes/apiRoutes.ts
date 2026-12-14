import { Router } from 'express';
import { apiGateway } from '../middleware/authGateway.js';
import { verifyRsaSignature } from '../middleware/rsaSignature.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import { loginTenant, getPublicKey, signTestPayload } from '../controllers/auth.controller.js';
import {
  createCharge,
  topupTenantWallet,
  getDashboardMetrics,
  getBenchmarkStats,
} from '../controllers/ledger.controller.js';
import { dbPool } from '../config/dbPool.js';

const router = Router();
const authLimiter = createRateLimiter(60, 30);

router.get('/health', (_req, res) => {
  res.json({
    status: 'success',
    service: 'LedgerGuard API Gateway',
    pool: dbPool.getPoolStats(),
  });
});

router.post('/auth/login', authLimiter, loginTenant);
router.get('/security/public-key', getPublicKey);
router.post('/security/sign-test', signTestPayload);

router.post('/ledger/charge', apiGateway, verifyRsaSignature, createCharge);
router.post('/ledger/topup', apiGateway, topupTenantWallet);
router.get('/analytics/usage', apiGateway, getDashboardMetrics);
router.get('/analytics/benchmark', apiGateway, getBenchmarkStats);

export default router;