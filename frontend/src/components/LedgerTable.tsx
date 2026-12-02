import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api';
import { LedgerEntry } from '../types';
import { CryptographicBadge } from './CryptographicBadge';
import { useTenant } from '../context/TenantContext';
import {
  Receipt,
  Search,
  Filter,
  PlusCircle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  X,
  CreditCard,
} from 'lucide-react';

export const LedgerTable: React.FC = () => {
  const { currentTenant, refreshWallet, addToast } = useTenant();

  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(15);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Top-Up Modal State
  const [isTopupOpen, setIsTopupOpen] = useState<boolean>(false);
  const [topupAmount, setTopupAmount] = useState<number>(250);
  const [isSubmittingTopup, setIsSubmittingTopup] = useState<boolean>(false);

  const fetchLedger = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (categoryFilter) params.append('serviceCategory', categoryFilter);
      if (statusFilter) params.append('status', statusFilter);
      if (search.trim()) params.append('search', search.trim());

      const res = await apiClient.get(`/api/ledger/entries?${params.toString()}`);
      if (res.data?.success) {
        setEntries(res.data.entries);
        setTotalCount(res.data.pagination.totalCount);
      }
    } catch (err) {
      console.warn('Ledger fetch error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit, categoryFilter, statusFilter, search]);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingTopup(true);
    try {
      const res = await apiClient.post('/api/ledger/topup', { amount: topupAmount });
      if (res.data?.success) {
        addToast('success', 'Prepaid Balance Credited', `$${topupAmount} successfully deposited to wallet.`);
        setIsTopupOpen(false);
        await refreshWallet();
        await fetchLedger();
      }
    } catch {
      addToast('error', 'Top-Up Failed', 'Unable to process wallet top-up.');
    } finally {
      setIsSubmittingTopup(false);
    }
  };

  const totalPages = Math.ceil(totalCount / limit) || 1;

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-indigo-400" />
            <span>Immutable Double-Entry Ledger</span>
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Cluster DB: <span className="text-indigo-400">ledgerguard_{currentTenant?.tenantId}</span> • ACID Multi-Document Atomicity
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setIsTopupOpen(true)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/20 transition"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Deposit Credits</span>
          </button>

          <button
            onClick={fetchLedger}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-indigo-400 transition"
            title="Refresh Ledger"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search Event ID, Idempotency Key..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs font-mono text-slate-400">
            <Filter className="w-3.5 h-3.5 text-indigo-400" />
            <span>Category:</span>
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-xs font-mono focus:outline-none focus:border-indigo-500"
          >
            <option value="">All Categories</option>
            <option value="compute">Compute</option>
            <option value="storage">Storage</option>
            <option value="api_gateway">API Gateway</option>
            <option value="vector_search">Vector Search</option>
            <option value="inference">Inference</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 text-xs font-mono focus:outline-none focus:border-indigo-500"
          >
            <option value="">All Statuses</option>
            <option value="committed">Committed</option>
            <option value="rolled_back">Rolled Back</option>
          </select>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="pb-3 px-3">Timestamp</th>
                <th className="pb-3 px-3">Event ID</th>
                <th className="pb-3 px-3">Idempotency Key</th>
                <th className="pb-3 px-3">Category</th>
                <th className="pb-3 px-3">Units</th>
                <th className="pb-3 px-3">Debit / Credit</th>
                <th className="pb-3 px-3">New Balance</th>
                <th className="pb-3 px-3">Status</th>
                <th className="pb-3 px-3 text-right">Cryptographic Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {entries.map((entry) => (
                <tr key={entry.eventId} className="hover:bg-slate-800/30 transition">
                  <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleString()}
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-200">{entry.eventId}</td>
                  <td className="py-3 px-3 text-slate-400 max-w-[140px] truncate" title={entry.idempotencyKey}>
                    {entry.idempotencyKey}
                  </td>
                  <td className="py-3 px-3 text-slate-300 capitalize">{entry.serviceCategory}</td>
                  <td className="py-3 px-3 text-slate-400">{entry.unitsConsumed} {entry.unitType}</td>
                  <td className="py-3 px-3 font-bold">
                    <span className={entry.direction === 'credit' ? 'text-emerald-400' : 'text-slate-100'}>
                      {entry.direction === 'credit' ? '+' : '-'}${entry.amount.toFixed(2)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-emerald-400 font-bold">${entry.newBalance.toFixed(2)}</td>
                  <td className="py-3 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      entry.status === 'committed'
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                    }`}>
                      {entry.status.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-right">
                    <CryptographicBadge entry={entry} />
                  </td>
                </tr>
              ))}
              {entries.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No matching ledger transactions found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <div>
            Showing {entries.length} of {totalCount} total entries (Page {page} of {totalPages})
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 transition disabled:opacity-30"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200">
              {page}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 hover:bg-slate-800 transition disabled:opacity-30"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Top-up Modal */}
      {isTopupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl shadow-black relative text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-100">Deposit Wallet Credits</h3>
              </div>
              <button
                onClick={() => setIsTopupOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleTopup} className="space-y-4">
              <div>
                <label className="text-xs font-mono text-slate-300 block mb-1">
                  Deposit Amount ($ USD)
                </label>
                <input
                  type="number"
                  min="10"
                  step="10"
                  value={topupAmount}
                  onChange={(e) => setTopupAmount(Number(e.target.value))}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-sm font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2">
                {[100, 250, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTopupAmount(preset)}
                    className="flex-1 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-slate-400 hover:text-indigo-400 hover:border-indigo-500 transition"
                  >
                    +${preset}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSubmittingTopup}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs tracking-wider uppercase transition shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
              >
                {isSubmittingTopup ? (
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
                ) : (
                  <span>Confirm Credit Deposit</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
