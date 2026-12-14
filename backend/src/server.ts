import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { config } from './config/env.js';
import { dbPool } from './config/dbPool.js';
import { traceLogger } from './middleware/traceLogger.js';
import { errorHandler } from './middleware/errorHandler.js';
import { SocketService } from './services/socketService.js';
import apiRoutes from './routes/api.routes.js';
import { logger } from './utils/logger.js';

const app = express();
const httpServer = http.createServer(app);

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(traceLogger);

app.use('/api', apiRoutes);
app.use(errorHandler);

SocketService.initialize(httpServer);

async function bootstrap(): Promise<void> {
  await dbPool.initialize();
  httpServer.listen(config.port, () => {
    logger.info(`LedgerGuard API Gateway running on http://localhost:${config.port}`);
  });
}

void bootstrap();

const gracefulShutdown = async (): Promise<void> => {
  logger.info('Shutting down LedgerGuard server...');
  await dbPool.shutdown();
  httpServer.close(() => {
    process.exit(0);
  });
};

process.on('SIGINT', () => void gracefulShutdown());
process.on('SIGTERM', () => void gracefulShutdown());