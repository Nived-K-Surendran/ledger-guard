import { Router } from 'express';
import { AuthController } from '../controllers/authController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';

const router = Router();

router.post('/login', AuthController.login);
router.post('/register', AuthController.registerTenant);
router.get('/tenants', AuthController.listTenants);
router.get('/profile', authGatewayMiddleware, AuthController.getProfile);

export default router;
