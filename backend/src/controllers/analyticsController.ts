import { Request, Response } from 'express';
import { AnalyticsService } from '../services/analyticsService.js';

export class AnalyticsController {
  /**
   * Complete aggregation summary for dashboard
   */
  static async getSummary(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const range = (req.query.range as '7d' | '30d' | 'ytd' | 'all') || '30d';

    const metrics = await AnalyticsService.getFullDashboardMetrics(tenantId, tenantDb, range);

    res.json({
      success: true,
      metrics,
      correlationId: req.correlationId,
    });
  }

  /**
   * Historical spend time-series line chart metrics ($match, $group)
   */
  static async getHistoricalSpend(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const range = (req.query.range as '7d' | '30d' | 'ytd' | 'all') || '30d';

    const data = await AnalyticsService.getHistoricalSpendMetrics(tenantId, tenantDb, range);

    res.json({
      success: true,
      range,
      data,
      correlationId: req.correlationId,
    });
  }

  /**
   * Service category breakdown ($bucket, $facet)
   */
  static async getCategoryBreakdown(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const range = (req.query.range as '7d' | '30d' | 'ytd' | 'all') || '30d';

    const categories = await AnalyticsService.getCategoryBreakdown(tenantId, tenantDb, range);

    res.json({
      success: true,
      range,
      categories,
      correlationId: req.correlationId,
    });
  }

  /**
   * Performance benchmark with .explain("executionStats") proving <5ms query execution
   */
  static async runBenchmark(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;

    const result = await AnalyticsService.runPerformanceBenchmark(tenantId, tenantDb);

    res.json({
      success: true,
      benchmark: result,
      correlationId: req.correlationId,
    });
  }
}
