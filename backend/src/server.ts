import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './config/env.js';
import { dbPool } from './config/dbPool.js';
import { logger } from './utils/logger.js';
import { SocketService } from './services/socketService.js';
import { traceLoggerMiddleware } from './middleware/traceLogger.js';
import { globalErrorHandler } from './middleware/errorHandler.js';
import { seedDatabase } from './utils/seedData.js';

// Route imports
import authRoutes from './routes/authRoutes.js';
import ledgerRoutes from './routes/ledgerRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import keyRoutes from './routes/keyRoutes.js';
import invoiceRoutes from './routes/invoiceRoutes.js';
import auditRoutes from './routes/auditRoutes.js';

const app = express();
const server = http.createServer(app);

// Security & Parsing Middlewares
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

app.use(cors({
  origin: (origin, callback) => {
    // Allow local development ports, Vite origin, and curl/testing tools
    if (!origin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
      callback(null, true);
    } else {
      callback(null, true);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-API-Key',
    'X-Correlation-ID',
    'X-Idempotency-Key',
    'X-Signature',
    'X-Signed-Timestamp',
    'X-Nonce',
  ],
  exposedHeaders: ['X-Correlation-ID'],
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Trace logging with Correlation IDs
app.use(traceLoggerMiddleware);

// Initialize Socket.io
const io = new SocketIOServer(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});
SocketService.init(io);

// Health check endpoint
app.get('/health', (_req, res) => {
  res.json({
    status: 'UP',
    service: 'LedgerGuard Billing Engine',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    poolStats: dbPool.getPoolStats(),
    memoryUsage: process.memoryUsage(),
  });
});

// Mount modular API routers
app.use('/api/auth', authRoutes);
app.use('/api/ledger', ledgerRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/keys', keyRoutes);
app.use('/api/invoice', invoiceRoutes);
app.use('/api/audit', auditRoutes);

// Centralized error handling
app.use(globalErrorHandler);

// Start server
async function startServer() {
  try {
    // 1. Initialize DB Pool (auto-spins In-Memory ReplSet if local mongo is down)
    await dbPool.initialize();

    // 2. Auto-seed sample tenants and realistic 30-day historical ledger data
    await seedDatabase();

    // 3. Listen on configured port
    server.listen(config.port, () => {
      logger.info(`LedgerGuard Enterprise Server is listening on http://localhost:${config.port}`);
      logger.info(`Environment: ${config.nodeEnv}`);
      logger.info(`Tenant DB Isolation Prefix: ledgerguard_<tenantId>`);
      logger.info(`WebSocket Gateway: Enabled on port ${config.port}`);
    });
  } catch (error) {
    logger.error('Fatal error during LedgerGuard server initialization:', { error });
    process.exit(1);
  }
}

// Graceful termination handling
const shutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);
  server.close(async () => {
    await dbPool.shutdown();
    logger.info('HTTP server closed, DB pool released.');
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Boot up
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export { app, server };
