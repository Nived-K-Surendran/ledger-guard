import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IAuditLog extends Document {
  tenantId: string;
  correlationId: string;
  action: string;
  endpoint: string;
  method: string;
  statusCode: number;
  ipAddress: string;
  signatureVerified: boolean;
  signerPublicKeyThumbprint?: string;
  details: Record<string, unknown>;
  timestamp: Date;
  createdAt: Date;
}

const AuditLogSchema: Schema<IAuditLog> = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    correlationId: {
      type: String,
      required: true,
      index: true,
    },
    action: {
      type: String,
      required: true,
    },
    endpoint: {
      type: String,
      required: true,
    },
    method: {
      type: String,
      required: true,
    },
    statusCode: {
      type: Number,
      required: true,
    },
    ipAddress: {
      type: String,
      default: '127.0.0.1',
    },
    signatureVerified: {
      type: Boolean,
      default: false,
    },
    signerPublicKeyThumbprint: {
      type: String,
    },
    details: {
      type: Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

AuditLogSchema.index({ tenantId: 1, timestamp: -1 });

export function getAuditLogModel(conn: mongoose.Connection): Model<IAuditLog> {
  if (conn.models['AuditLog']) {
    return conn.models['AuditLog'] as Model<IAuditLog>;
  }
  return conn.model<IAuditLog>('AuditLog', AuditLogSchema);
}
