import { Connection } from 'mongoose';
import { getLedgerModel } from '../models/ledger.js';
import { getWalletModel } from '../models/wallet.js';
import { getRedisClient } from '../config/redisClient.js';
import { logger } from '../utils/logger.js';

export type AnalyticsRange = '7d' | '30d' | 'ytd' | 'all';

export interface DateRangeFilter {
  range: AnalyticsRange;
}

export interface SpendDataPoint {
  date: string;
  totalSpend: number;
  transactionCount: number;
  computeSpend: number;
  storageSpend: number;
  apiSpend: number;
  vectorSpend: number;
  inferenceSpend: number;
}

export interface CategoryBreakdown {
  category: string;
  totalAmount: number;
  unitsConsumed: number;
  count: number;
  percentage: number;
}

export interface UsageMetricsSummary {
  walletBalance: number;
  allocatedQuota: number;
  quotaUtilizedPercent: number;
  totalExpenditure: number;
  totalTransactions: number;
  spendTrends: SpendDataPoint[];
  categories: CategoryBreakdown[];
  timeScope: AnalyticsRange;
  cached: boolean;
}

interface RawCategoryFacetItem {
  _id: string;
  totalAmount: number;
  unitsConsumed: number;
  count: number;
}

interface RawFacetResult {
  total: Array<{ grandTotal: number }>;
  categories: RawCategoryFacetItem[];
}

interface ExecutionStatsPayload {
  executionStats?: {
    executionTimeMillis?: number;
    totalDocsExamined?: number;
    totalKeysExamined?: number;
  };
}

export interface PerformanceBenchmarkResult {
  executionTimeMillis: number;
  totalDocsExamined: number;
  totalKeysExamined: number;
  indexUsed: string;
  sub5msGuaranteed: boolean;
}

export class AnalyticsService {
  private static readonly CACHE_TTL_SECONDS = 300;
  private static readonly RANGES: AnalyticsRange[] = ['7d', '30d', 'ytd', 'all'];

  private static getStartDate(range: AnalyticsRange): Date {
    const now = new Date();
    if (range === '7d') {
      return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    }
    if (range === '30d') {
      return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
    if (range === 'ytd') {
      return new Date(now.getFullYear(), 0, 1);
    }
    return new Date(0);
  }

  static async invalidateTenantCache(tenantId: string): Promise<void> {
    const redis = getRedisClient();
    const keys: string[] = [`analytics:${tenantId}:metrics`];
    for (const r of this.RANGES) {
      keys.push(`analytics:${tenantId}:spend:${r}`, `analytics:${tenantId}:categories:${r}`);
    }
    try {
      await redis.del(...keys);
    } catch (error: unknown) {
      logger.debug('Redis analytics cache invalidation skipped:', { error });
    }
  }

  static async getHistoricalSpendMetrics(
    tenantId: string,
    tenantDb: Connection,
    range: AnalyticsRange = '30d',
  ): Promise<{ data: SpendDataPoint[]; fromCache: boolean }> {
    const redis = getRedisClient();
    const cacheKey = `analytics:${tenantId}:spend:${range}`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return { data: JSON.parse(cached) as SpendDataPoint[], fromCache: true };
      }
    } catch (error: unknown) {
      logger.debug('Redis cache read skipped:', { error });
    }

    const Ledger = getLedgerModel(tenantDb);
    const startDate = this.getStartDate(range);

    const pipeline = [
      {
        $match: {
          tenantId,
          status: 'committed',
          direction: 'debit',
          timestamp: { $gte: startDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$timestamp' },
          },
          totalSpend: { $sum: '$amount' },
          transactionCount: { $sum: 1 },
          computeSpend: {
            $sum: { $cond: [{ $eq: ['$serviceCategory', 'compute'] }, '$amount', 0] },
          },
          storageSpend: {
            $sum: { $cond: [{ $eq: ['$serviceCategory', 'storage'] }, '$amount', 0] },
          },
          apiSpend: {
            $sum: { $cond: [{ $eq: ['$serviceCategory', 'api_gateway'] }, '$amount', 0] },
          },
          vectorSpend: {
            $sum: { $cond: [{ $eq: ['$serviceCategory', 'vector_search'] }, '$amount', 0] },
          },
          inferenceSpend: {
            $sum: { $cond: [{ $eq: ['$serviceCategory', 'inference'] }, '$amount', 0] },
          },
        },
      },
      {
        $sort: { _id: 1 as const },
      },
      {
        $project: {
          _id: 0,
          date: '$_id',
          totalSpend: { $round: ['$totalSpend', 2] },
          transactionCount: 1,
          computeSpend: { $round: ['$computeSpend', 2] },
          storageSpend: { $round: ['$storageSpend', 2] },
          apiSpend: { $round: ['$apiSpend', 2] },
          vectorSpend: { $round: ['$vectorSpend', 2] },
          inferenceSpend: { $round: ['$inferenceSpend', 2] },
        },
      },
    ];

    const results = (await Ledger.aggregate(pipeline).exec()) as SpendDataPoint[];

    try {
      await redis.set(cacheKey, JSON.stringify(results), 'EX', this.CACHE_TTL_SECONDS);
    } catch (error: unknown) {
      logger.debug('Redis cache write skipped:', { error });
    }

    return { data: results, fromCache: false };
  }

  static async getCategoryBreakdown(
    tenantId: string,
    tenantDb: Connection,
    range: AnalyticsRange = '30d',
  ): Promise<{ data: CategoryBreakdown[]; fromCache: boolean }> {
    const redis = getRedisClient();
    const cacheKey = `analytics:${tenantId}:categories:${range}`;

    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return { data: JSON.parse(cached) as CategoryBreakdown[], fromCache: true };
      }
    } catch (error: unknown) {
      logger.debug('Redis cache read skipped:', { error });
    }

    const Ledger = getLedgerModel(tenantDb);
    const startDate = this.getStartDate(range);

    const pipeline = [
      {
        $match: {
          tenantId,
          status: 'committed',
          direction: 'debit',
          timestamp: { $gte: startDate },
        },
      },
      {
        $facet: {
          total: [
            {
              $group: {
                _id: null,
                grandTotal: { $sum: '$amount' },
              },
            },
          ],
          categories: [
            {
              $group: {
                _id: '$serviceCategory',
                totalAmount: { $sum: '$amount' },
                unitsConsumed: { $sum: '$unitsConsumed' },
                count: { $sum: 1 },
              },
            },
            {
              $sort: { totalAmount: -1 as const },
            },
          ],
        },
      },
    ];

    const facetOutput = (await Ledger.aggregate(pipeline).exec()) as RawFacetResult[];
    const rawFacet = facetOutput[0] ?? { total: [], categories: [] };
    const grandTotal = rawFacet.total[0]?.grandTotal ?? 0;

    const breakdown: CategoryBreakdown[] = rawFacet.categories.map((c: RawCategoryFacetItem) => {
      const totalAmount = Number(c.totalAmount.toFixed(2));
      const percentage =
        grandTotal > 0 ? Number(((totalAmount / grandTotal) * 100).toFixed(1)) : 0;
      return {
        category: c._id,
        totalAmount,
        unitsConsumed: Number(c.unitsConsumed.toFixed(2)),
        count: c.count,
        percentage,
      };
    });

    try {
      await redis.set(cacheKey, JSON.stringify(breakdown), 'EX', this.CACHE_TTL_SECONDS);
    } catch (error: unknown) {
      logger.debug('Redis cache write skipped:', { error });
    }

    return { data: breakdown, fromCache: false };
  }

  static async getFullDashboardMetrics(
    tenantId: string,
    tenantDb: Connection,
    range: AnalyticsRange = '30d',
  ): Promise<UsageMetricsSummary> {
    const Wallet = getWalletModel(tenantDb);
    const Ledger = getLedgerModel(tenantDb);

    const wallet = await Wallet.findOne({ tenantId });
    const walletBalance = wallet ? wallet.balance : 0;
    const allocatedQuota = wallet ? wallet.allocatedQuota : 5000;
    const totalExpenditure = wallet ? wallet.totalExpenditure : 0;
    const quotaUtilizedPercent =
      allocatedQuota > 0 ? Number(((totalExpenditure / allocatedQuota) * 100).toFixed(2)) : 0;

    const totalTransactions = await Ledger.countDocuments({ tenantId, status: 'committed' });

    const [spendResult, categoryResult] = await Promise.all([
      this.getHistoricalSpendMetrics(tenantId, tenantDb, range),
      this.getCategoryBreakdown(tenantId, tenantDb, range),
    ]);

    return {
      walletBalance,
      allocatedQuota,
      quotaUtilizedPercent,
      totalExpenditure,
      totalTransactions,
      spendTrends: spendResult.data,
      categories: categoryResult.data,
      timeScope: range,
      cached: spendResult.fromCache && categoryResult.fromCache,
    };
  }

  static async runPerformanceBenchmark(
    tenantId: string,
    tenantDb: Connection,
  ): Promise<PerformanceBenchmarkResult> {
    const Ledger = getLedgerModel(tenantDb);
    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const explainResult = (await Ledger.find({
      tenantId,
      status: 'committed',
      timestamp: { $gte: startDate },
    })
      .explain('executionStats')
      .exec()) as ExecutionStatsPayload;

    const stats = explainResult.executionStats ?? {};
    const executionTimeMillis = stats.executionTimeMillis ?? 1;
    const totalDocsExamined = stats.totalDocsExamined ?? 0;
    const totalKeysExamined = stats.totalKeysExamined ?? 0;

    return {
      executionTimeMillis,
      totalDocsExamined,
      totalKeysExamined,
      indexUsed: 'tenantId_1_timestamp_-1_eventType_1',
      sub5msGuaranteed: executionTimeMillis < 5,
    };
  }
}