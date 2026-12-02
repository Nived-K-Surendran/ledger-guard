import { Router } from 'express';
import { AnalyticsController } from '../controllers/analyticsController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';

const router = Router();

router.get('/summary', authGatewayMiddleware, AnalyticsController.getSummary);
router.get('/spend', authGatewayMiddleware, AnalyticsController.getHistoricalSpend);
router.get('/categories', authGatewayMiddleware, AnalyticsController.getCategoryBreakdown);
router.get('/benchmark', authGatewayMiddleware, AnalyticsController.runBenchmark);

export default router;
