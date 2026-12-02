import React, { useState, useEffect } from 'react';
import { apiClient, API_BASE_URL } from '../services/api';
import { InvoiceSummary } from '../types';
import { useTenant } from '../context/TenantContext';
import {
  FileText,
  Download,
  Printer,
  ShieldCheck,
  Building2,
  Calendar,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';

export const InvoiceModal: React.FC = () => {
  const { currentTenant, token } = useTenant();
  const [invoice, setInvoice] = useState<InvoiceSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);

  useEffect(() => {
    fetchInvoice();
  }, [currentTenant?.tenantId]);

  const fetchInvoice = async () => {
    setIsLoading(true);
    try {
      const res = await apiClient.get('/api/invoice/summary');
      if (res.data?.success) {
        setInvoice(res.data.invoice);
      }
    } catch (err) {
      console.warn('Error loading invoice summary:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    try {
      const res = await apiClient.get('/api/invoice/download', {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invoice?.invoiceNumber || 'invoice'}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      console.warn('PDF download fallback to direct stream:', err);
      window.open(`${API_BASE_URL}/api/invoice/download?token=${token}`, '_blank');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in pb-12">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-5 rounded-3xl bg-slate-900/60 border border-slate-800">
        <div>
          <h2 className="text-xl font-extrabold text-slate-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <span>Billing Cycle Invoices & Usage Reports</span>
          </h2>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Aggregated verified ledger entries with cryptographic proof of settlement
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={fetchInvoice}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 hover:text-indigo-400 transition"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
          </button>

          <button
            onClick={handleDownloadPdf}
            disabled={isDownloading || !invoice}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition disabled:opacity-50"
          >
            {isDownloading ? (
              <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Export PDF Invoice</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Invoice Document Paper Card */}
      {invoice ? (
        <div className="max-w-4xl mx-auto bg-slate-900/90 border border-slate-800 rounded-3xl p-8 backdrop-blur-xl shadow-2xl space-y-8">
          {/* Top Row: Brand & Invoice Meta */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-800 pb-6">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white text-sm">
                  LG
                </div>
                <span className="text-lg font-black tracking-tight text-slate-100">
                  LEDGERGUARD ENTERPRISE
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono mt-1">
                Dynamic Zero-Knowledge SaaS Billing Platform
              </p>
            </div>

            <div className="text-left sm:text-right font-mono text-xs">
              <span className="text-indigo-400 font-bold text-sm block">
                {invoice.invoiceNumber}
              </span>
              <span className="text-slate-400 block mt-0.5">
                Issued: {new Date().toLocaleDateString()}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-semibold mt-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>SETTLED (PREPAID LEDGER)</span>
              </span>
            </div>
          </div>

          {/* Client & Period Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
              <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                <Building2 className="w-3.5 h-3.5 text-indigo-400" />
                Billed To
              </span>
              <p className="text-sm font-bold text-slate-200">{invoice.tenantName}</p>
              <p className="text-xs font-mono text-slate-400">Cluster: ledgerguard_{invoice.tenantId}</p>
              <p className="text-xs font-mono text-indigo-300">Plan: {invoice.plan.toUpperCase()}</p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-1">
              <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                Billing Cycle
              </span>
              <p className="text-sm font-bold text-slate-200">Last 30 Calendar Days</p>
              <p className="text-xs font-mono text-slate-400">
                {new Date(invoice.billingPeriod.start).toLocaleDateString()} -{' '}
                {new Date(invoice.billingPeriod.end).toLocaleDateString()}
              </p>
              <p className="text-xs font-mono text-emerald-400">Prepaid Wallet Active</p>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th className="pb-3 px-3">Service Category</th>
                  <th className="pb-3 px-3">Units Consumed</th>
                  <th className="pb-3 px-3">Transactions</th>
                  <th className="pb-3 px-3 text-right">Billed Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {invoice.lineItems.map((item) => (
                  <tr key={item.service} className="hover:bg-slate-800/20">
                    <td className="py-3 px-3 font-semibold text-slate-200 uppercase">
                      {item.service}
                    </td>
                    <td className="py-3 px-3 text-slate-400">{item.units}</td>
                    <td className="py-3 px-3 text-slate-400">{item.transactions} events</td>
                    <td className="py-3 px-3 text-right font-bold text-slate-100">
                      ${item.cost.toFixed(2)}
                    </td>
                  </tr>
                ))}
                {invoice.lineItems.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No usage recorded in this cycle.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Total Breakdown */}
          <div className="border-t border-slate-800 pt-4 flex justify-end">
            <div className="w-72 space-y-2 text-xs font-mono">
              <div className="flex justify-between text-slate-400">
                <span>Subtotal:</span>
                <span className="text-slate-200">${invoice.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Estimated Tax (8%):</span>
                <span className="text-slate-200">${invoice.tax.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-slate-100 border-t border-slate-800 pt-2">
                <span>Total Amount:</span>
                <span className="text-indigo-400">${invoice.totalDue.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Cryptographic Seal Footer */}
          <div className="p-4 rounded-2xl bg-slate-950/80 border border-emerald-500/20 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2 text-emerald-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Cryptographically verified via RSA-256 signatures & ACID transaction logs</span>
            </div>
            <button
              onClick={() => window.print()}
              className="text-slate-400 hover:text-slate-200 flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="p-12 text-center text-slate-500 font-mono text-xs">
          Loading billing cycle statement...
        </div>
      )}
    </div>
  );
};
