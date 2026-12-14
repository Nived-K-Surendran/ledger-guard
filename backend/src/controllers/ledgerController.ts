import { Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { TenantRequest } from '../middleware/authGateway.js';
import { LedgerService } from '../services/ledgerService.js';
import { AnalyticsService, AnalyticsRange } from '../services/analyticsService.js';
import { ServiceCategory, UnitType } from '../models/ledger.js';

export const createCharge = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.tenantId || !req.tenantDb) {
      res.status(401).json({ status: 'error', message: 'Missing tenant context' });
      return;
    }

    const body = req.body as {
      idempotencyKey?: string;
      serviceCategory?: ServiceCategory;
      amount?: number;
      unitsConsumed?: number;
      unitType?: UnitType;
      metadata?: Record<string, unknown>;
      simulateFailure?: boolean;
    };

    const idempotencyKey =
      req.header('x-idempotency-key') || body.idempotencyKey || `idem_${randomUUID()}`;

    if (typeof body.amount !== 'number' || body.amount <= 0) {
      res.status(400).json({ status: 'error', message: 'amount must be a positive number' });
      return;
    }

    const result = await LedgerService.processTransaction({
      tenantId: req.tenantId,
      tenantDb: req.tenantDb,
      idempotencyKey,
      serviceCategory: body.serviceCategory ?? 'api_gateway',
      amount: body.amount,
      unitsConsumed: body.unitsConsumed ?? 1,
      unitType: body.unitType ?? 'requests',
      signature: String(res.locals.signature ?? 'UNSIGNED'),
      signedTimestamp: Number(res.locals.signedTimestamp ?? Date.now()),
      correlationId: req.correlationId ?? `corr_${randomUUID().slice(0, 8)}`,
      metadata: body.metadata,
      simulateFailure: Boolean(body.simulateFailure),
    });

    await AnalyticsService.invalidateTenantCache(req.tenantId);

    res.status(result.isIdempotentReplay ? 200 : 201).json(result);
  } catch (error: unknown) {
    next(error);
  }
};

export const topupTenantWallet = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.tenantId || !req.tenantDb) {
      res.status(401).json({ status: 'error', message: 'Missing tenant context' });
      return;
    }

    const { amount } = req.body as { amount?: number };
    if (typeof amount !== 'number' || amount <= 0) {
      res.status(400).json({ status: 'error', message: 'amount must be a positive number' });
      return;
    }

    const wallet = await LedgerService.topupWallet(
      req.tenantId,
      req.tenantDb,
      amount,
      req.correlationId ?? `corr_${randomUUID().slice(0, 8)}`,
    );

    await AnalyticsService.invalidateTenantCache(req.tenantId);

    res.json({ status: 'success', wallet });
  } catch (error: unknown) {
    next(error);
  }
};

export const getDashboardMetrics = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.tenantId || !req.tenantDb) {
      res.status(401).json({ status: 'error', message: 'Missing tenant context' });
      return;
    }

    const rawRange = String(req.query.range ?? '30d');
    const range: AnalyticsRange =
      rawRange === '7d' || rawRange === '30d' || rawRange === 'ytd' || rawRange === 'all'
        ? rawRange
        : '30d';

    const summary = await AnalyticsService.getFullDashboardMetrics(
      req.tenantId,
      req.tenantDb,
      range,
    );

    res.json({ status: 'success', tenantId: req.tenantId, ...summary });
  } catch (error: unknown) {
    next(error);
  }
};

export const getBenchmarkStats = async (
  req: TenantRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.tenantId || !req.tenantDb) {
      res.status(401).json({ status: 'error', message: 'Missing tenant context' });
      return;
    }

    const benchmark = await AnalyticsService.runPerformanceBenchmark(
      req.tenantId,
      req.tenantDb,
    );

    res.json({ status: 'success', tenantId: req.tenantId, benchmark });
  } catch (error: unknown) {
    next(error);
  }
};