import React, { useState } from 'react';
import { useTenant } from '../context/TenantContext';
import { Shield, ArrowRight, Building2, Lock, Sparkles, CheckCircle2 } from 'lucide-react';

interface LoginProps {
  onOpenNewTenantModal: () => void;
}

export const Login: React.FC<LoginProps> = ({ onOpenNewTenantModal }) => {
  const { login } = useTenant();
  const [selectedTenant, setSelectedTenant] = useState<string>('company-a');
  const [customTenant, setCustomTenant] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenantToLogin = customTenant.trim() ? customTenant.trim().toLowerCase() : selectedTenant;
    if (!tenantToLogin) return;

    setIsLoading(true);
    try {
      await login(tenantToLogin, email || `admin@${tenantToLogin}.io`);
    } catch {
      // Handled in context toast
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F19] flex items-center justify-center p-6 relative overflow-hidden">
      {/* Background Glow Accents */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-600/15 rounded-full blur-[128px] pointer-events-none"></div>
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-[128px] pointer-events-none"></div>

      <div className="max-w-md w-full bg-slate-900/90 border border-slate-800 rounded-3xl p-8 backdrop-blur-xl shadow-2xl shadow-black relative z-10">
        {/* Header */}
        <div className="text-center space-y-3 mb-8">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-indigo-600 to-emerald-400 p-0.5 shadow-xl shadow-indigo-500/20 flex items-center justify-center">
            <div className="w-full h-full bg-[#0B0F19] rounded-[14px] flex items-center justify-center">
              <Shield className="w-7 h-7 text-indigo-400" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-100 tracking-tight">
              LedgerGuard Access
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Zero-Knowledge Multi-Tenant Gateway
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Quick Select Preset Tenants */}
          <div className="space-y-2">
            <label className="text-xs font-mono font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Select Enterprise Cluster</span>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              {/* Company A Card */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTenant('company-a');
                  setCustomTenant('');
                }}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  selectedTenant === 'company-a' && !customTenant
                    ? 'border-indigo-500 bg-indigo-600/15 text-indigo-300 shadow-lg shadow-indigo-500/10'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <span className="text-xs font-bold text-slate-200">Company A</span>
                  {selectedTenant === 'company-a' && !customTenant && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                </div>
                <span className="text-[10px] font-mono text-slate-400 truncate">
                  ledgerguard_company-a
                </span>
                <span className="text-[9px] font-mono text-emerald-400 mt-1">Enterprise ($10k Quota)</span>
              </button>

              {/* Company B Card */}
              <button
                type="button"
                onClick={() => {
                  setSelectedTenant('company-b');
                  setCustomTenant('');
                }}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  selectedTenant === 'company-b' && !customTenant
                    ? 'border-indigo-500 bg-indigo-600/15 text-indigo-300 shadow-lg shadow-indigo-500/10'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <span className="text-xs font-bold text-slate-200">Company B</span>
                  {selectedTenant === 'company-b' && !customTenant && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                </div>
                <span className="text-[10px] font-mono text-slate-400 truncate">
                  ledgerguard_company-b
                </span>
                <span className="text-[9px] font-mono text-indigo-400 mt-1">Growth ($5k Quota)</span>
              </button>
            </div>
          </div>

          {/* Or Custom Tenant ID */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-slate-400 flex items-center justify-between">
              <span>Or Custom Tenant Cluster ID</span>
              <span className="text-[10px] text-slate-500">Auto-provisioned</span>
            </label>
            <input
              type="text"
              value={customTenant}
              onChange={(e) => setCustomTenant(e.target.value)}
              placeholder="e.g. acme-corp"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-200 text-sm font-mono placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <label className="text-xs font-mono text-slate-400">Admin Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@enterprise.io"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-slate-200 text-sm placeholder:text-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white font-semibold text-sm shadow-xl shadow-indigo-600/30 flex items-center justify-center gap-2 transition disabled:opacity-50"
          >
            {isLoading ? (
              <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin"></div>
            ) : (
              <>
                <span>Connect Tenant Cluster</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            <span>RSA-256 JWT Signed</span>
          </div>

          <button
            onClick={onOpenNewTenantModal}
            className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Register New Tenant</span>
          </button>
        </div>
      </div>
    </div>
  );
};
