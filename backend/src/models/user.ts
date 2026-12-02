import mongoose, { Schema, Document, Model } from 'mongoose';

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  name: string;
  tenantId: string;
  orgRole: 'admin' | 'developer' | 'auditor';
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema: Schema<IUser> = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    orgRole: {
      type: String,
      enum: ['admin', 'developer', 'auditor'],
      default: 'admin',
    },
  },
  {
    timestamps: true,
  }
);

export function getUserModel(conn: mongoose.Connection): Model<IUser> {
  if (conn.models['User']) {
    return conn.models['User'] as Model<IUser>;
  }
  return conn.model<IUser>('User', UserSchema);
}
