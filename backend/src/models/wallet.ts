import { Schema, Document, Model, Connection } from 'mongoose';

export interface IWallet extends Document {
  tenantId: string;
  balance: number;
  allocatedQuota: number;
  totalExpenditure: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const WalletSchema = new Schema<IWallet>(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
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
      min: 0,
    },
    totalExpenditure: {
      type: Number,
      required: true,
      default: 0.0,
      min: 0,
    },
    version: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

export function getWalletModel(conn: Connection): Model<IWallet> {
  if (conn.models['Wallet']) {
    return conn.models['Wallet'] as Model<IWallet>;
  }
  return conn.model<IWallet>('Wallet', WalletSchema);
}