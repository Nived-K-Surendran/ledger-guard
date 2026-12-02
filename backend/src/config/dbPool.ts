import mongoose, { Connection } from 'mongoose';
import { config } from './env.js';
import { logger } from '../utils/logger.js';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

interface PoolEntry {
  connection: Connection;
  tenantId: string;
  lastAccessed: number;
}

class DynamicDatabasePool {
  private masterConnection: Connection | null = null;
  private tenantPool = new Map<string, PoolEntry>();
  private evictionTimer: NodeJS.Timeout | null = null;
  private memoryReplSet: MongoMemoryReplSet | null = null;
  private activeMongoUri: string = config.mongoUri;
  private readonly IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes idle eviction
  private isInitialized = false;

  /**
   * Initializes master connection and sets up eviction worker
   */
  async initialize(): Promise<void> {
    if (this.isInitialized && this.masterConnection) {
      return;
    }

    try {
      logger.info('Attempting connection to MongoDB...', { uri: this.activeMongoUri });
      this.masterConnection = await mongoose.createConnection(this.activeMongoUri, {
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 3000,
      }).asPromise();

      logger.info('Connected to MongoDB Master successfully.');
    } catch (err) {
      logger.warn('External MongoDB connection unreachable. Initializing in-memory MongoDB ReplicaSet for ACID transactions...');
      try {
        this.memoryReplSet = await MongoMemoryReplSet.create({
          replSet: { count: 1, storageEngine: 'wiredTiger' },
        });
        this.activeMongoUri = this.memoryReplSet.getUri();
        logger.info('In-Memory MongoDB ReplicaSet started at ' + this.activeMongoUri);

        this.masterConnection = await mongoose.createConnection(this.activeMongoUri).asPromise();
        logger.info('Master connection established to In-Memory ReplicaSet.');
      } catch (memErr) {
        logger.error('Failed to start in-memory MongoDB ReplicaSet:', { error: memErr });
        throw memErr;
      }
    }

    // Start background eviction reaper
    this.evictionTimer = setInterval(() => {
      this.evictIdleConnections();
    }, 60 * 1000); // Check every minute

    this.isInitialized = true;
  }

  /**
   * Retrieves the master DB connection
   */
  getMasterConnection(): Connection {
    if (!this.masterConnection) {
      throw new Error('Master database connection has not been initialized.');
    }
    return this.masterConnection;
  }

  /**
   * Retrieves or dynamically provisions an isolated database connection for a tenant.
   * Isolates data in `ledgerguard_<tenantId>`.
   */
  async getTenantConnection(tenantId: string): Promise<Connection> {
    if (!tenantId || typeof tenantId !== 'string') {
      throw new Error('Invalid tenantId provided to database pool.');
    }

    const normalizedTenant = tenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const dbName = `ledgerguard_${normalizedTenant}`;

    // 1. Check if cached connection exists and is alive
    const cached = this.tenantPool.get(normalizedTenant);
    if (cached && cached.connection.readyState === 1) {
      cached.lastAccessed = Date.now();
      return cached.connection;
    }

    if (!this.masterConnection) {
      await this.initialize();
    }

    if (!this.masterConnection) {
      throw new Error('Unable to establish master connection for tenant provisioning.');
    }

    logger.info(`Provisioning isolated tenant DB connection: [${dbName}]`, { tenantId: normalizedTenant });

    // 2. Use MongoDB dynamic useDb switching with caching
    const tenantConnection = this.masterConnection.useDb(dbName, { useCache: true });

    this.tenantPool.set(normalizedTenant, {
      connection: tenantConnection,
      tenantId: normalizedTenant,
      lastAccessed: Date.now(),
    });

    return tenantConnection;
  }

  /**
   * Evicts idle connections that have not been queried for more than IDLE_TIMEOUT_MS
   */
  private evictIdleConnections(): void {
    const now = Date.now();
    for (const [tenantId, entry] of this.tenantPool.entries()) {
      if (now - entry.lastAccessed > this.IDLE_TIMEOUT_MS) {
        logger.info(`Evicting idle tenant connection: [ledgerguard_${tenantId}]`);
        // Clean from pool
        this.tenantPool.delete(tenantId);
      }
    }
  }

  /**
   * Explicitly closes and drops a tenant connection from pool (useful for tenant offboarding)
   */
  async closeTenantConnection(tenantId: string): Promise<void> {
    const normalized = tenantId.trim().toLowerCase();
    if (this.tenantPool.has(normalized)) {
      this.tenantPool.delete(normalized);
      logger.info(`Tenant connection [ledgerguard_${normalized}] safely released from pool.`);
    }
  }

  /**
   * Returns pool statistics
   */
  getPoolStats(): { activeTenants: number; tenants: string[]; isReplicaSet: boolean } {
    return {
      activeTenants: this.tenantPool.size,
      tenants: Array.from(this.tenantPool.keys()),
      isReplicaSet: true,
    };
  }

  /**
   * Graceful shutdown of all connections and timers
   */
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
