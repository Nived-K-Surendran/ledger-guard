import { Router } from 'express';
import { AuditController } from '../controllers/auditController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';

const router = Router();

router.get('/', authGatewayMiddleware, AuditController.getAuditLogs);

export default router;
