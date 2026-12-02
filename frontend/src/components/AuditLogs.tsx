import React, { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api';
import { AuditLog } from '../types';
import { useTenant } from '../context/TenantContext';
import {
  ShieldCheck,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Hash,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export const AuditLogs: React.FC = () => {
  const { currentTenant } = useTenant();

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(20);
  const [search, setSearch] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.get(`/api/audit?page=${page}&limit=${limit}`);
      if (res.data?.success) {
        setLogs(res.data.logs);
        setTotalCount(res.data.pagination.totalCount);
      }
    } catch (err) {
      console.warn('Error fetching audit logs:', err);
    } finally {
      setIsLoading(false);
    }
  }, [page, limit]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filteredLogs = search.trim()
    ? logs.filter(
        (l) =>
          l.correlationId.toLowerCase().includes(search.toLowerCase()) ||
          l.endpoint.toLowerCase().includes(search.toLowerCase()) ||
          l.action.toLowerCase().includes(search.toLowerCase())
      )
    : logs;

  const totalPages = Math.ceil(totalCount / limit) || 1;

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-400" />
            <span>End-to-End Cryptographic Audit Trail</span>
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Correlation ID trace logs tracking Gateway → Redis → MongoDB isolated state
          </p>
        </div>

        <button
          onClick={fetchLogs}
          disabled={isLoading}
          className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-indigo-400 transition"
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
        </button>
      </div>

      {/* Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800 flex items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Correlation ID, Endpoint, Action..."
            className="w-full pl-9 pr-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
        <div className="text-xs font-mono text-slate-400 hidden sm:block">
          Active Cluster: <span className="text-indigo-400">ledgerguard_{currentTenant?.tenantId}</span>
        </div>
      </div>

      {/* Logs Table */}
      <div className="p-6 rounded-3xl bg-slate-900/80 border border-slate-800">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="pb-3 px-3">Timestamp</th>
                <th className="pb-3 px-3">Correlation ID</th>
                <th className="pb-3 px-3">Method & Route</th>
                <th className="pb-3 px-3">HTTP Status</th>
                <th className="pb-3 px-3">Signature Verified</th>
                <th className="pb-3 px-3">Client IP</th>
                <th className="pb-3 px-3 text-right">Duration (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredLogs.map((log) => {
                const duration = (log.details?.durationMs as number) || 12;
                return (
                  <tr key={log._id || log.correlationId} className="hover:bg-slate-800/30 transition">
                    <td className="py-3 px-3 text-slate-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-3 px-3 font-semibold text-indigo-300">
                      <span className="flex items-center gap-1">
                        <Hash className="w-3 h-3 text-slate-500" />
                        {log.correlationId}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-slate-200">
                      <span className="font-bold text-slate-400 mr-1.5">{log.method}</span>
                      <span>{log.endpoint}</span>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.statusCode < 300
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                        }`}
                      >
                        {log.statusCode}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {log.signatureVerified ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>RSA-256 Valid</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <XCircle className="w-3.5 h-3.5" />
                          <span>JWT Gateway</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-400">{log.ipAddress}</td>
                    <td className="py-3 px-3 text-right text-slate-300 font-bold">{duration}ms</td>
                  </tr>
                );
              })}
              {filteredLogs.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No audit records matching query.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs font-mono text-slate-400">
          <div>
            Showing {filteredLogs.length} of {totalCount} total audit records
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
    </div>
  );
};
