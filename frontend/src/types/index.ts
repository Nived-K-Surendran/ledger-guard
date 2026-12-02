export type ServiceCategory = 'compute' | 'storage' | 'api_gateway' | 'vector_search' | 'inference';
export type EventType = 'usage_charge' | 'credit_topup' | 'quota_adjustment' | 'refund';
export type Direction = 'debit' | 'credit';
export type UnitType = 'requests' | 'gb_hours' | 'token_units' | 'compute_core_hours';
export type TransactionStatus = 'committed' | 'rolled_back' | 'pending';

export interface Tenant {
  tenantId: string;
  name: string;
  plan: 'starter' | 'growth' | 'enterprise';
  status: 'active' | 'suspended';
  apiKey: string;
  rsaPublicKey: string;
  rsaPrivateKey?: string;
  spendQuota: number;
  createdAt?: string;
}

export interface Wallet {
  tenantId: string;
  balance: number;
  allocatedQuota: number;
  totalExpenditure: number;
  currency: string;
  version: number;
  updatedAt?: string;
}

export interface LedgerEntry {
  _id?: string;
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
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface SpendDataPoint {
  date: string;
  totalSpend: number;
  transactionCount: number;
  computeSpend: number;
  storageSpend: number;
  apiSpend: number;
  vectorSpend: number;
  inferenceSpend: number;
}

export interface CategoryBreakdown {
  category: string;
  totalAmount: number;
  unitsConsumed: number;
  count: number;
  percentage: number;
}

export interface UsageMetricsSummary {
  walletBalance: number;
  allocatedQuota: number;
  quotaUtilizedPercent: number;
  totalExpenditure: number;
  totalTransactions: number;
  spendTrends: SpendDataPoint[];
  categories: CategoryBreakdown[];
  timeScope: string;
  cached: boolean;
}

export interface AuditLog {
  _id: string;
  tenantId: string;
  correlationId: string;
  action: string;
  endpoint: string;
  method: string;
  statusCode: number;
  ipAddress: string;
  signatureVerified: boolean;
  signerPublicKeyThumbprint?: string;
  details?: Record<string, unknown>;
  timestamp: string;
}

export interface InvoiceLineItem {
  service: string;
  units: number;
  transactions: number;
  cost: number;
}

export interface InvoiceSummary {
  invoiceNumber: string;
  tenantId: string;
  tenantName: string;
  plan: string;
  billingPeriod: {
    start: string;
    end: string;
  };
  currentBalance: number;
  allocatedQuota: number;
  subtotal: number;
  tax: number;
  totalDue: number;
  status: string;
  lineItems: InvoiceLineItem[];
  recentTransactions: LedgerEntry[];
}

export interface BenchmarkResult {
  executionTimeMillis: number;
  totalDocsExamined: number;
  totalKeysExamined: number;
  indexUsed: string;
  sub5msGuaranteed: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
}
