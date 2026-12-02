import mongoose, { Schema, Document, Model } from 'mongoose';

export type ServiceCategory = 'compute' | 'storage' | 'api_gateway' | 'vector_search' | 'inference';
export type EventType = 'usage_charge' | 'credit_topup' | 'quota_adjustment' | 'refund';
export type Direction = 'debit' | 'credit';
export type UnitType = 'requests' | 'gb_hours' | 'token_units' | 'compute_core_hours';
export type TransactionStatus = 'committed' | 'rolled_back' | 'pending';

export interface ILedgerEntry extends Document {
  eventId: string;
  idempotencyKey: string;
  tenantId: string;
  serviceCategory: ServiceCategory;
  eventType: EventType;
  direction: Direction;
  amount: number;
  unitsConsumed: number;
  unitType: UnitType;
  previousBalance: number;
  newBalance: number;
  status: TransactionStatus;
  signature: string;
  signedTimestamp: number;
  correlationId: string;
  metadata: Record<string, unknown>;
  timestamp: Date;
  createdAt: Date;
  updatedAt: Date;
}

const LedgerSchema: Schema<ILedgerEntry> = new Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    serviceCategory: {
      type: String,
      enum: ['compute', 'storage', 'api_gateway', 'vector_search', 'inference'],
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: ['usage_charge', 'credit_topup', 'quota_adjustment', 'refund'],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ['debit', 'credit'],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    unitsConsumed: {
      type: Number,
      required: true,
      min: 0,
    },
    unitType: {
      type: String,
      enum: ['requests', 'gb_hours', 'token_units', 'compute_core_hours'],
      required: true,
    },
    previousBalance: {
      type: Number,
      required: true,
    },
    newBalance: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ['committed', 'rolled_back', 'pending'],
      default: 'committed',
      index: true,
    },
    signature: {
      type: String,
      required: true,
    },
    signedTimestamp: {
      type: Number,
      required: true,
    },
    correlationId: {
      type: String,
      required: true,
      index: true,
    },
    metadata: {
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

// High-performance compound indexes for <5ms query execution
LedgerSchema.index({ tenantId: 1, timestamp: -1, eventType: 1 });
LedgerSchema.index({ serviceCategory: 1, timestamp: -1 });

export function getLedgerModel(conn: mongoose.Connection): Model<ILedgerEntry> {
  if (conn.models['Ledger']) {
    return conn.models['Ledger'] as Model<ILedgerEntry>;
  }
  return conn.model<ILedgerEntry>('Ledger', LedgerSchema);
}
