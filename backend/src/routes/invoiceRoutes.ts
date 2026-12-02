import { Router } from 'express';
import { InvoiceController } from '../controllers/invoiceController.js';
import { authGatewayMiddleware } from '../middleware/authGateway.js';

const router = Router();

router.get('/summary', authGatewayMiddleware, InvoiceController.getInvoiceSummary);
router.get('/download', authGatewayMiddleware, InvoiceController.downloadPdf);

export default router;
