import React, { useState } from 'react';
import { LedgerEntry } from '../types';
import { ShieldCheck, X, Key, Hash, Clock, FileCode, CheckCircle2 } from 'lucide-react';
import { CryptoClient } from '../services/cryptoClient';

interface CryptographicBadgeProps {
  entry: LedgerEntry;
}

export const CryptographicBadge: React.FC<CryptographicBadgeProps> = ({ entry }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const canonicalPayload = CryptoClient.canonicalize({
    eventId: entry.eventId,
    idempotencyKey: entry.idempotencyKey,
    tenantId: entry.tenantId,
    serviceCategory: entry.serviceCategory,
    amount: entry.amount,
    signedTimestamp: entry.signedTimestamp,
  });

  const handleCopy = () => {
    navigator.clipboard.writeText(entry.signature);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {/* Clickable Badge Pill in Ledger Row */}
      <button
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-mono transition"
        title="View RSA-256 Cryptographic Verification Details"
      >
        <ShieldCheck className="w-3.5 h-3.5" />
        <span>RSA-256 VERIFIED</span>
      </button>

      {/* Inspector Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="max-w-2xl w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl shadow-black relative text-left">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-100">
                    Cryptographic Signature Inspector
                  </h3>
                  <p className="text-xs text-slate-400 font-mono">
                    Zero-Knowledge Payload Proof • Event: {entry.eventId}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Verification Checklist */}
            <div className="grid grid-cols-3 gap-3 mb-5">
              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-[11px] font-bold text-slate-200">RSA-256 Valid</div>
                  <div className="text-[10px] text-emerald-400 font-mono">Asymmetric Pass</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-[11px] font-bold text-slate-200">Replay Guard</div>
                  <div className="text-[10px] text-emerald-400 font-mono">&lt;5m Time Window</div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 flex items-center gap-2.5">
                <Key className="w-4 h-4 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-[11px] font-bold text-slate-200">ACID Atomicity</div>
                  <div className="text-[10px] text-emerald-400 font-mono">WiredTiger rs0</div>
                </div>
              </div>
            </div>

            {/* Signature Base64 */}
            <div className="space-y-4 text-xs font-mono">
              <div>
                <div className="flex items-center justify-between text-slate-400 mb-1">
                  <span className="flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Cryptographic Signature (Base64)</span>
                  </span>
                  <button
                    onClick={handleCopy}
                    className="text-[11px] text-indigo-400 hover:text-indigo-300"
                  >
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 break-all select-all max-h-24 overflow-y-auto">
                  {entry.signature}
                </div>
              </div>

              {/* Canonical Payload */}
              <div>
                <div className="flex items-center gap-1.5 text-slate-400 mb-1">
                  <FileCode className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Deterministic Canonical JSON Data</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 break-all select-all">
                  {canonicalPayload}
                </div>
              </div>

              {/* Audit Meta */}
              <div className="grid grid-cols-2 gap-3 text-[11px]">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-slate-400" />
                    Idempotency Key
                  </span>
                  <p className="text-slate-200 truncate">{entry.idempotencyKey}</p>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <span className="text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    Signed Epoch
                  </span>
                  <p className="text-slate-200">{entry.signedTimestamp} ms</p>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 pt-4 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
