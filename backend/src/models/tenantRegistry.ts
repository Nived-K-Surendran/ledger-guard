import mongoose, { Schema, Document, Model } from 'mongoose';

export interface ITenantRegistry extends Document {
  tenantId: string;
  name: string;
  plan: 'starter' | 'growth' | 'enterprise';
  status: 'active' | 'suspended';
  apiKey: string;
  rsaPublicKey: string;
  rsaPrivateKey: string;
  spendQuota: number;
  createdAt: Date;
  updatedAt: Date;
}

const TenantRegistrySchema: Schema<ITenantRegistry> = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      lowercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    plan: {
      type: String,
      enum: ['starter', 'growth', 'enterprise'],
      default: 'growth',
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    apiKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    rsaPublicKey: {
      type: String,
      required: true,
    },
    rsaPrivateKey: {
      type: String,
      required: true,
    },
    spendQuota: {
      type: Number,
      required: true,
      default: 5000,
    },
  },
  {
    timestamps: true,
  }
);

export function getTenantRegistryModel(conn: mongoose.Connection): Model<ITenantRegistry> {
  if (conn.models['TenantRegistry']) {
    return conn.models['TenantRegistry'] as Model<ITenantRegistry>;
  }
  return conn.model<ITenantRegistry>('TenantRegistry', TenantRegistrySchema);
}
