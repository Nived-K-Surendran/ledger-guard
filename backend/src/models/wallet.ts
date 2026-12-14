aimport mongoose, { Connection } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { config } from './env.js';
import { logger } from '../utils/logger.js';

interface PoolEntry {
  connection: Connection;
  tenantId: string;
  lastAccessed: number;
}

class DynamicDatabasePool {
  private masterConnection: Connection | null = null;
  private initPromise: Promise<void> | null = null;
  private tenantPool = new Map<string, PoolEntry>();
  private evictionTimer: NodeJS.Timeout | null = null;
  private memoryReplSet: MongoMemoryReplSet | null = null;
  private activeMongoUri: string = config.mongoUri;
  private readonly IDLE_TIMEOUT_MS = 15 * 60 * 1000;
  private isInitialized = false;

  private normalizeTenantId(tenantId: string): string {
    const normalized = tenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (!normalized) {
      throw new Error('Invalid tenantId provided to database pool.');
    }
    return normalized;
  }

  async initialize(): Promise<void> {
    if (this.isInitialized && this.masterConnection?.readyState === 1) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.runInitialize().finally(() => {
      this.initPromise = null;
    });

    return this.initPromise;
  }

  private async runInitialize(): Promise<void> {
    try {
      logger.info('Attempting connection to MongoDB...', { uri: this.activeMongoUri });
      this.masterConnection = await mongoose
        .createConnection(this.activeMongoUri, {
          serverSelectionTimeoutMS: 2500,
          connectTimeoutMS: 3000,
        })
        .asPromise();

      logger.info('Connected to MongoDB Master successfully.');
    } catch {
      logger.warn(
        'External MongoDB connection unreachable. Initializing in-memory MongoDB ReplicaSet for ACID transactions...',
      );
      this.memoryReplSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger' },
      });
      this.activeMongoUri = this.memoryReplSet.getUri();
      logger.info(`In-Memory MongoDB ReplicaSet started at ${this.activeMongoUri}`);

      this.masterConnection = await mongoose.createConnection(this.activeMongoUri).asPromise();
      logger.info('Master connection established to In-Memory ReplicaSet.');
    }

    if (!this.evictionTimer) {
      this.evictionTimer = setInterval(() => {
        this.evictIdleConnections();
      }, 60 * 1000);
      this.evictionTimer.unref();
    }

    this.isInitialized = true;
  }

  getMasterConnection(): Connection {
    if (!this.masterConnection || this.masterConnection.readyState !== 1) {
      throw new Error('Master database connection has not been initialized.');
    }
    return this.masterConnection;
  }

  async getTenantConnection(tenantId: string): Promise<Connection> {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new Error('Invalid tenantId provided to database pool.');
    }

    const normalizedTenant = this.normalizeTenantId(tenantId);
    const dbName = `ledgerguard_${normalizedTenant}`;

    await this.initialize();

    const master = this.getMasterConnection();
    const cached = this.tenantPool.get(normalizedTenant);

    if (cached && cached.connection.readyState === 1 && master.readyState === 1) {
      cached.lastAccessed = Date.now();
      return cached.connection;
    }

    logger.info(`Provisioning isolated tenant DB connection: [${dbName}]`, {
      tenantId: normalizedTenant,
    });

    const tenantConnection = master.useDb(dbName, { useCache: true });

    this.tenantPool.set(normalizedTenant, {
      connection: tenantConnection,
      tenantId: normalizedTenant,
      lastAccessed: Date.now(),
    });

    return tenantConnection;
  }

  private evictIdleConnections(): void {
    const now = Date.now();
    for (const [tenantId, entry] of this.tenantPool.entries()) {
      if (now - entry.lastAccessed > this.IDLE_TIMEOUT_MS) {
        logger.info(`Evicting idle tenant connection: [ledgerguard_${tenantId}]`);
        this.tenantPool.delete(tenantId);
      }
    }
  }

  async closeTenantConnection(tenantId: string): Promise<void> {
    const normalized = this.normalizeTenantId(tenantId);
    if (this.tenantPool.has(normalized)) {
      this.tenantPool.delete(normalized);
      logger.info(`Tenant connection [ledgerguard_${normalized}] safely released from pool.`);
    }
  }

  getPoolStats(): { activeTenants: number; tenants: string[]; isReplicaSet: boolean } {
    return {
      activeTenants: this.tenantPool.size,
      tenants: Array.from(this.tenantPool.keys()),
      isReplicaSet: Boolean(this.memoryReplSet),
    };
  }

  async shutdown(): Promise<void> {
    if (this.evictionTimer) {
      clearInterval(this.evictionTimer);
      this.evictionTimer = null;
    }

    this.tenantPool.clear();

    if (this.masterConnection) {
      await this.masterConnection.close();
      this.masterConnection = null;
    }

    if (this.memoryReplSet) {
      await this.memoryReplSet.stop();
      this.memoryReplSet = null;
    }

    this.isInitialized = false;
    logger.info('Database pool shutdown completed.');
  }
}

export const dbPool = new DynamicDatabasePool();