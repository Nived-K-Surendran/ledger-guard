import { Request, Response } from 'express';
import { getAuditLogModel } from '../models/auditLog.js';

export class AuditController {
  /**
   * Retrieves paginated audit trace logs for tenant admin inspection
   */
  static async getAuditLogs(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const AuditLog = getAuditLogModel(tenantDb);

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
    const skip = (page - 1) * limit;

    const [logs, totalCount] = await Promise.all([
      AuditLog.find({ tenantId }).sort({ timestamp: -1 }).skip(skip).limit(limit).lean(),
      AuditLog.countDocuments({ tenantId }),
    ]);

    res.json({
      success: true,
      logs,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages: Math.ceil(totalCount / limit),
      },
      correlationId: req.correlationId,
    });
  }
}
