import { Router } from 'express';
import { KeyController } from '../controllers/keyController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';

const router = Router();

router.get('/', authGatewayMiddleware, KeyController.getKeyDetails);
router.post('/rotate', authGatewayMiddleware, KeyController.rotateKeys);

export default router;
