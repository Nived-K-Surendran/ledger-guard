import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IWallet extends Document {
  tenantId: string;
  balance: number;
  allocatedQuota: number;
  totalExpenditure: number;
  currency: string;
  version: number;
  updatedAt: Date;
  createdAt: Date;
}

const WalletSchema: Schema<IWallet> = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    balance: {
      type: Number,
      required: true,
      default: 1000.0,
      min: 0,
    },
    allocatedQuota: {
      type: Number,
      required: true,
      default: 5000.0,
    },
    totalExpenditure: {
      type: Number,
      required: true,
      default: 0.0,
    },
    currency: {
      type: String,
      required: true,
      default: 'USD',
    },
    version: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

export function getWalletModel(conn: mongoose.Connection): Model<IWallet> {
  if (conn.models['Wallet']) {
    return conn.models['Wallet'] as Model<IWallet>;
  }
  return conn.model<IWallet>('Wallet', WalletSchema);
}
