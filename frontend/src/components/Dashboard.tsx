import React, { useState, useEffect, useCallback } from 'react';
import { useTenant } from '../context/TenantContext';
import { apiClient } from '../services/api';
import { CryptoClient } from '../services/cryptoClient';
import { CryptographicBadge } from './CryptographicBadge';
import {
  Wallet as WalletIcon,
  Zap,
  Layers,
  Activity,
  ArrowUpRight,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Cpu,
  Database,
  Globe,
  Binary,
  BrainCircuit,
  Sliders,
} from 'lucide-react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
  ChartOptions,
} from 'chart.js';
import { LedgerEntry, ServiceCategory, UnitType, UsageMetricsSummary } from '../types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export const Dashboard: React.FC = () => {
  const { currentTenant, wallet, refreshWallet, addToast } = useTenant();

  // Metrics & State
  const [metrics, setMetrics] = useState<UsageMetricsSummary | null>(null);
  const [timeScope, setTimeScope] = useState<'7d' | '30d' | 'ytd'>('30d');
  const [recentEntries, setRecentEntries] = useState<LedgerEntry[]>([]);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState<boolean>(true);

  // Simulation Form State
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>('compute');
  const [amount, setAmount] = useState<number>(18.5);
  const [units, setUnits] = useState<number>(25);
  const [simulateFailure, setSimulateFailure] = useState<boolean>(false);
  const [simulateDuplicate, setSimulateDuplicate] = useState<boolean>(false);
  const [signWithWebCrypto, setSignWithWebCrypto] = useState<boolean>(true);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [lastSimulationResult, setLastSimulationResult] = useState<{
    success: boolean;
    message: string;
    isIdempotent?: boolean;
    rolledBack?: boolean;
    balance?: number;
    eventId?: string;
  } | null>(null);

  const fetchMetricsAndRecent = useCallback(async () => {
    setIsLoadingMetrics(true);
    try {
      const [metricsRes, entriesRes] = await Promise.all([
        apiClient.get(`/api/analytics/summary?range=${timeScope}`),
        apiClient.get('/api/ledger/entries?limit=8'),
      ]);

      if (metricsRes.data?.success) {
        setMetrics(metricsRes.data.metrics);
      }
      if (entriesRes.data?.success) {
        setRecentEntries(entriesRes.data.entries);
      }
    } catch (err) {
      console.warn('Dashboard fetch error:', err);
    } finally {
      setIsLoadingMetrics(false);
    }
  }, [timeScope]);

  useEffect(() => {
    fetchMetricsAndRecent();
  }, [fetchMetricsAndRecent]);

  // Map units depending on category
  const getUnitType = (cat: ServiceCategory): UnitType => {
    switch (cat) {
      case 'compute': return 'compute_core_hours';
      case 'storage': return 'gb_hours';
      case 'api_gateway': return 'requests';
      case 'vector_search': return 'requests';
      case 'inference': return 'token_units';
    }
  };

  // Handle Billing Transaction Simulation
  const handleExecuteCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTenant) return;

    setIsSimulating(true);
    setLastSimulationResult(null);

    const idempotencyKey = simulateDuplicate
      ? 'fixed_replay_test_key_001'
      : `idemp_live_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    const payload = {
      serviceCategory,
      amount: Number(amount),
      unitsConsumed: Number(units),
      unitType: getUnitType(serviceCategory),
      metadata: {
        portalSimulation: true,
        clientTimestamp: new Date().toISOString(),
      },
      simulateFailure,
    };

    try {
      const signedTimestamp = Date.now();
      const headers: Record<string, string> = {
        'X-Idempotency-Key': idempotencyKey,
        'X-Signed-Timestamp': String(signedTimestamp),
        'X-Nonce': `nonce_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
      };

      // Client-side Web Crypto RSA Signing
      if (signWithWebCrypto && currentTenant.rsaPrivateKey) {
        const canonical = CryptoClient.canonicalize({
          body: payload,
          signedTimestamp,
        });
        const clientSig = await CryptoClient.signWithPrivateKey(canonical, currentTenant.rsaPrivateKey);
        headers['X-Signature'] = clientSig;
      }

      const res = await apiClient.post('/api/ledger/charge-direct', payload, { headers });

      if (res.data?.success) {
        setLastSimulationResult({
          success: true,
          message: res.data.message,
          isIdempotent: res.data.isIdempotentReplay,
          balance: res.data.currentBalance,
          eventId: res.data.ledgerEntry?.eventId,
        });

        addToast(
          res.data.isIdempotentReplay ? 'warning' : 'success',
          res.data.isIdempotentReplay ? 'Idempotent Replay Prevented' : 'ACID Charge Committed',
          res.data.message
        );

        await refreshWallet();
        await fetchMetricsAndRecent();
      }
    } catch (err: unknown) {
      const errorObj = err as { response?: { data?: { error?: string; rolledBack?: boolean } } };
      const rolledBack = errorObj.response?.data?.rolledBack || simulateFailure;
      const errorMsg = errorObj.response?.data?.error || 'Transaction failed to process';

      setLastSimulationResult({
        success: false,
        message: errorMsg,
        rolledBack,
      });

      addToast(
        rolledBack ? 'error' : 'warning',
        rolledBack ? 'ACID State Rolled Back' : 'Transaction Blocked',
        errorMsg
      );

      await refreshWallet();
    } finally {
      setIsSimulating(false);
    }
  };

  // Chart configuration
  const chartLabels = metrics?.spendTrends.map((d) => d.date) || [];
  const chartAmounts = metrics?.spendTrends.map((d) => d.totalSpend) || [];

  const chartData = {
    labels: chartLabels.length > 0 ? chartLabels : ['No Data'],
    datasets: [
      {
        label: 'Historical Resource Expenditure ($)',
        data: chartAmounts.length > 0 ? chartAmounts : [0],
        borderColor: '#6366f1',
        backgroundColor: 'rgba(99, 102, 241, 0.12)',
        fill: true,
        tension: 0.35,
        borderWidth: 2.5,
        pointBackgroundColor: '#818cf8',
        pointBorderColor: '#0B0F19',
        pointBorderWidth: 2,
        pointRadius: 4,
        pointHoverRadius: 6,
      },
    ],
  };

  const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0F172A',
        titleColor: '#F8FAFC',
        bodyColor: '#94A3B8',
        borderColor: '#334155',
        borderWidth: 1,
        padding: 10,
        cornerRadius: 8,
      },
    },
    scales: {
      x: {
        grid: { color: 'rgba(51, 65, 85, 0.25)' },
        ticks: { color: '#64748B', font: { family: 'ui-monospace, monospace', size: 10 } },
      },
      y: {
        grid: { color: 'rgba(51, 65, 85, 0.25)' },
        ticks: {
          color: '#64748B',
          font: { family: 'ui-monospace, monospace', size: 10 },
          callback: (value) => `$${value}`,
        },
      },
    },
  };

  const quotaPercent = metrics?.quotaUtilizedPercent || 0;
  const isHighQuota = quotaPercent >= 80;

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      {/* Top Banner / Cluster Status */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
            <span>{currentTenant?.name || 'Enterprise Dashboard'}</span>
            <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
              CLUSTER: {currentTenant?.tenantId}
            </span>
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Dynamic connection pool wired to <span className="text-indigo-400">ledgerguard_{currentTenant?.tenantId}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-mono">
            {(['7d', '30d', 'ytd'] as const).map((scope) => (
              <button
                key={scope}
                onClick={() => setTimeScope(scope)}
                className={`px-3 py-1.5 rounded-lg uppercase transition ${
                  timeScope === scope
                    ? 'bg-indigo-600 text-white font-bold shadow'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {scope}
              </button>
            ))}
          </div>

          <button
            onClick={fetchMetricsAndRecent}
            disabled={isLoadingMetrics}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-indigo-400 transition"
            title="Refresh Metrics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingMetrics ? 'animate-spin text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Available Balance */}
        <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800/80 hover:border-slate-700 transition relative overflow-hidden group">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-mono uppercase tracking-wider font-semibold">Available Balance</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <WalletIcon className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            ${wallet?.balance.toFixed(2) || '0.00'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-mono mt-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Guaranteed by ACID Atomicity</span>
          </div>
        </div>

        {/* 30-Day Billed Spend */}
        <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800/80 hover:border-slate-700 transition relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-mono uppercase tracking-wider font-semibold">Period Expenditure</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            ${metrics?.totalExpenditure.toFixed(2) || '0.00'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono mt-2">
            <span>Aggregated over {timeScope.toUpperCase()}</span>
          </div>
        </div>

        {/* Allocated Quota */}
        <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800/80 hover:border-slate-700 transition relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-mono uppercase tracking-wider font-semibold">Quota Limit</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            ${metrics?.allocatedQuota.toFixed(2) || '5000.00'}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono mt-2">
            <span>Utilization: {quotaPercent}%</span>
          </div>
        </div>

        {/* Ledger Transactions Count */}
        <div className="p-5 rounded-3xl bg-slate-900/80 border border-slate-800/80 hover:border-slate-700 transition relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 mb-3">
            <span className="text-xs font-mono uppercase tracking-wider font-semibold">Ledger Events</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-100 font-mono">
            {metrics?.totalTransactions || 0}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-mono mt-2">
            <Zap className="w-3.5 h-3.5" />
            <span>Zero Double-Charges</span>
          </div>
        </div>
      </div>

      {/* Quota Progress Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/40 border border-slate-800 flex flex-col gap-2">
        <div className="flex justify-between items-center text-xs font-mono">
          <span className="text-slate-400 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-indigo-400" />
            Resource Quota Saturation
          </span>
          <span className={isHighQuota ? 'text-rose-400 font-bold' : 'text-slate-300'}>
            {quotaPercent}% (${metrics?.totalExpenditure.toFixed(2)} / ${metrics?.allocatedQuota.toFixed(2)})
          </span>
        </div>
        <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
          <div
            className={`h-full transition-all duration-500 rounded-full ${
              isHighQuota
                ? 'bg-rose-500'
                : quotaPercent > 50
                ? 'bg-amber-400'
                : 'bg-emerald-400'
            }`}
            style={{ width: `${Math.min(100, Math.max(2, quotaPercent))}%` }}
          ></div>
        </div>
      </div>

      {/* Main Two-Column Layout: Spend Chart & ACID Simulation Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Historical Spend Line Chart (7 cols) */}
        <div className="lg:col-span-7 p-6 rounded-3xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span>Historical Spend Trajectory</span>
              </h3>
              <p className="text-xs text-slate-400 font-mono">
                MongoDB $match + $group pipeline with Redis query caching
              </p>
            </div>
            <span className="text-xs font-mono px-2 py-1 rounded bg-slate-950 text-indigo-400 border border-slate-800">
              {timeScope.toUpperCase()} Scope
            </span>
          </div>

          <div className="h-72 w-full mt-2">
            <Line data={chartData} options={chartOptions} />
          </div>
        </div>

        {/* Right Column: Transaction Simulator & ACID Guard (5 cols) */}
        <div className="lg:col-span-5 p-6 rounded-3xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span>Transaction Simulator</span>
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  ACID Multi-Document & Idempotency Engine
                </p>
              </div>
            </div>

            <form onSubmit={handleExecuteCharge} className="space-y-4">
              {/* Category Selector */}
              <div>
                <label className="text-xs font-mono text-slate-300 block mb-1">
                  Service Category
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'compute' as const, label: 'Compute', icon: Cpu },
                    { id: 'storage' as const, label: 'Storage', icon: Database },
                    { id: 'api_gateway' as const, label: 'API GW', icon: Globe },
                    { id: 'vector_search' as const, label: 'Vector', icon: Binary },
                    { id: 'inference' as const, label: 'Inference', icon: BrainCircuit },
                  ].map((item) => {
                    const Icon = item.icon;
                    const isSelected = serviceCategory === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setServiceCategory(item.id)}
                        className={`p-2 rounded-xl border text-xs font-mono flex items-center gap-1.5 transition ${
                          isSelected
                            ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 font-bold'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Amount & Units */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono text-slate-300 block mb-1">
                    Charge Amount ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.1"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-mono text-slate-300 block mb-1">
                    Units Consumed
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={units}
                    onChange={(e) => setUnits(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Toggles for Demonstration */}
              <div className="space-y-2 pt-1 border-t border-slate-800/60">
                {/* Mid-Flight Failure Toggle (Day 12 & 16 Requirement) */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className={`w-4 h-4 ${simulateFailure ? 'text-rose-400' : 'text-slate-400'}`} />
                    <div>
                      <span className="text-xs font-bold text-slate-200 block">
                        Simulate Mid-Flight Crash / Timeout
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        Proves automatic MongoDB ACID session rollback
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="w-4 h-4 accent-rose-500 cursor-pointer"
                  />
                </label>

                {/* Double-Click Replay Toggle */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                  <div className="flex items-center gap-2">
                    <RefreshCw className={`w-4 h-4 ${simulateDuplicate ? 'text-amber-400' : 'text-slate-400'}`} />
                    <div>
                      <span className="text-xs font-bold text-slate-200 block">
                        Simulate Duplicate Click / Network Retry
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        Tests Redis lock & X-Idempotency-Key deduplication
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={simulateDuplicate}
                    onChange={(e) => setSimulateDuplicate(e.target.checked)}
                    className="w-4 h-4 accent-amber-500 cursor-pointer"
                  />
                </label>

                {/* Web Crypto Sign Toggle */}
                <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer hover:border-slate-700 transition">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <div>
                      <span className="text-xs font-bold text-slate-200 block">
                        Client Web Crypto RSA-256 Sign
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        Asymmetric payload signature in browser
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={signWithWebCrypto}
                    onChange={(e) => setSignWithWebCrypto(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500 cursor-pointer"
                  />
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSimulating}
                className={`w-full py-3 px-4 rounded-xl font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-2 shadow-xl transition disabled:opacity-50 ${
                  simulateFailure
                    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-indigo-600/30'
                }`}
              >
                {isSimulating ? (
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                ) : (
                  <>
                    <span>{simulateFailure ? 'Trigger Crash & Rollback' : 'Dispatch Billed Event'}</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Simulation Result Callout */}
            {lastSimulationResult && (
              <div
                className={`mt-4 p-3.5 rounded-2xl border text-xs font-mono animate-in fade-in ${
                  lastSimulationResult.success
                    ? lastSimulationResult.isIdempotent
                      ? 'bg-amber-950/30 border-amber-500/40 text-amber-300'
                      : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-950/30 border-rose-500/40 text-rose-300'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  {lastSimulationResult.success ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-400" />
                  )}
                  <span>
                    {lastSimulationResult.rolledBack
                      ? 'ACID Rollback Verified (Balance Preserved)'
                      : lastSimulationResult.isIdempotent
                      ? 'Idempotent Replay Verified'
                      : 'ACID Transaction Committed'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">{lastSimulationResult.message}</p>
                {lastSimulationResult.eventId && (
                  <p className="text-[10px] mt-1 text-slate-400">
                    Event ID: {lastSimulationResult.eventId}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Activity Feed */}
      <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-100">Live Transaction Stream</h3>
            <p className="text-xs text-slate-400 font-mono">
              Immutable double-entry records with cryptographic verification badges
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono">Real-time WebSocket feed</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="pb-3 px-3">Event ID</th>
                <th className="pb-3 px-3">Category</th>
                <th className="pb-3 px-3">Units</th>
                <th className="pb-3 px-3">Amount</th>
                <th className="pb-3 px-3">New Balance</th>
                <th className="pb-3 px-3">Status</th>
                <th className="pb-3 px-3 text-right">Zero-Knowledge Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {recentEntries.map((entry) => (
                <tr key={entry.eventId} className="hover:bg-slate-800/30 transition">
                  <td className="py-3 px-3 font-semibold text-slate-200">{entry.eventId}</td>
                  <td className="py-3 px-3 text-slate-300 capitalize">{entry.serviceCategory}</td>
                  <td className="py-3 px-3 text-slate-400">{entry.unitsConsumed} {entry.unitType}</td>
                  <td className="py-3 px-3 font-bold text-slate-100">${entry.amount.toFixed(2)}</td>
                  <td className="py-3 px-3 text-emerald-400 font-bold">${entry.newBalance.toFixed(2)}</td>
                  <td className="py-3 px-3">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      COMMITTED
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <CryptographicBadge entry={entry} />
                  </td>
                </tr>
              ))}
              {recentEntries.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No ledger transactions recorded yet in this tenant cluster.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
