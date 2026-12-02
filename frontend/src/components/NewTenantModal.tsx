import React, { useState } from 'react';
import { useTenant } from '../context/TenantContext';
import { Sparkles, X, Building2, Layers, ArrowRight } from 'lucide-react';

interface NewTenantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NewTenantModal: React.FC<NewTenantModalProps> = ({ isOpen, onClose }) => {
  const { registerNewTenant } = useTenant();

  const [tenantId, setTenantId] = useState('');
  const [name, setName] = useState('');
  const [plan, setPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !name) return;

    setIsSubmitting(true);
    try {
      await registerNewTenant(tenantId.trim().toLowerCase(), name.trim(), plan);
      onClose();
    } catch {
      // Handled in context toast
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl shadow-black relative text-left">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-emerald-400 p-0.5 flex items-center justify-center">
              <div className="w-full h-full bg-[#0B0F19] rounded-[10px] flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-indigo-400" />
              </div>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">Provision Tenant Cluster</h3>
              <p className="text-[11px] text-slate-400 font-mono">Dynamic Isolated Database</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-mono text-slate-300 block mb-1">
              Organization Name
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!tenantId) {
                    setTenantId(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '-'));
                  }
                }}
                placeholder="e.g. Acme FinTech Corp"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-mono text-slate-300 block mb-1">
              Tenant Cluster ID (Unique Slug)
            </label>
            <input
              type="text"
              required
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
              placeholder="e.g. acme-fintech"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-mono placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
            />
            <span className="text-[10px] text-slate-500 font-mono mt-1 block">
              MongoDB Database will be isolated as <span className="text-indigo-400">ledgerguard_{tenantId || '<slug>'}</span>
            </span>
          </div>

          <div>
            <label className="text-xs font-mono text-slate-300 block mb-1">
              Subscription Plan
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'starter' as const, name: 'Starter', quota: '$2,500' },
                { id: 'growth' as const, name: 'Growth', quota: '$5,000' },
                { id: 'enterprise' as const, name: 'Enterprise', quota: '$15,000' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlan(p.id)}
                  className={`p-2.5 rounded-xl border text-center transition ${
                    plan === p.id
                      ? 'bg-indigo-600/20 border-indigo-500 text-indigo-300 font-bold'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs">{p.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">{p.quota}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] font-mono text-slate-400 space-y-1">
            <div className="flex items-center gap-1.5 text-indigo-300 font-semibold">
              <Layers className="w-3.5 h-3.5" />
              <span>Automated Cluster Provisioning</span>
            </div>
            <p>
              Generates dedicated RSA-2048 key pair, seeds prepaid wallet, and registers cluster in runtime connection pool.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-semibold text-xs tracking-wider uppercase transition shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
          >
            {isSubmitting ? (
              <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
            ) : (
              <>
                <span>Provision Cluster Now</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
