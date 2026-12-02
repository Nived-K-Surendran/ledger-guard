import { Connection } from 'mongoose';

declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
      orgRole?: 'admin' | 'developer' | 'auditor';
      tenantDb?: Connection;
      correlationId?: string;
      verifiedPublicKey?: string;
      idempotencyKey?: string;
    }
  }
}

export {};
