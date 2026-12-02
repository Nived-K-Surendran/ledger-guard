import React from 'react';
import { useTenant } from '../context/TenantContext';
import { Shield, Radio, Wallet as WalletIcon, LogOut, ChevronDown, Building2 } from 'lucide-react';

interface NavbarProps {
  onOpenNewTenantModal: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenNewTenantModal }) => {
  const { currentTenant, wallet, tenantsList, login, logout } = useTenant();

  return (
    <header className="h-16 border-b border-slate-800 bg-[#0E1526]/80 backdrop-blur-md sticky top-0 z-30 px-6 flex items-center justify-between">
      {/* Brand Logo */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-emerald-400 p-0.5 shadow-lg shadow-indigo-500/20 flex items-center justify-center">
          <div className="w-full h-full bg-[#0B0F19] rounded-[10px] flex items-center justify-center">
            <Shield className="w-5 h-5 text-indigo-400" />
          </div>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-white via-slate-200 to-indigo-300 bg-clip-text text-transparent">
              LedgerGuard
            </span>
            <span className="text-[10px] uppercase tracking-wider font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              v1.0 Zero-Knowledge
            </span>
          </div>
          <p className="text-[11px] text-slate-400 font-mono">Dynamic Multi-Tenant Engine</p>
        </div>
      </div>

      {/* Right Action Bar */}
      <div className="flex items-center gap-4">
        {/* Live WebSocket Status Pill */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-950/40 border border-emerald-500/30 text-emerald-400 text-xs font-mono">
          <Radio className="w-3.5 h-3.5 animate-pulse text-emerald-400" />
          <span>LIVE CLUSTER SYNC</span>
        </div>

        {/* Dynamic Tenant Database Switcher */}
        {currentTenant && (
          <div className="relative group">
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-700/80 px-3 py-1.5 rounded-xl cursor-pointer hover:border-indigo-500/50 transition">
              <Building2 className="w-4 h-4 text-indigo-400" />
              <div className="text-left">
                <p className="text-xs font-semibold text-slate-200 leading-tight">
                  {currentTenant.name}
                </p>
                <p className="text-[10px] text-slate-400 font-mono">
                  db: ledgerguard_{currentTenant.tenantId}
                </p>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 ml-1" />
            </div>

            {/* Switcher Dropdown */}
            <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-800 rounded-xl shadow-2xl shadow-black p-2 hidden group-hover:block transition z-40">
              <p className="text-[11px] font-mono text-slate-400 px-3 py-1 uppercase tracking-wider">
                Switch Database Cluster
              </p>
              <div className="space-y-1 mt-1">
                {tenantsList.map((t) => (
                  <button
                    key={t.tenantId}
                    onClick={() => login(t.tenantId)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition flex items-center justify-between ${
                      t.tenantId === currentTenant.tenantId
                        ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div>
                      <div className="font-semibold">{t.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        ledgerguard_{t.tenantId}
                      </div>
                    </div>
                    {t.tenantId === currentTenant.tenantId && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                    )}
                  </button>
                ))}
              </div>

              <div className="border-t border-slate-800 my-2 pt-2">
                <button
                  onClick={onOpenNewTenantModal}
                  className="w-full text-center text-xs font-semibold text-indigo-400 hover:text-indigo-300 py-1.5 rounded-lg hover:bg-indigo-950/30 transition"
                >
                  + Provision New Tenant Cluster
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Wallet Pill */}
        {wallet && (
          <div className="hidden md:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <WalletIcon className="w-4 h-4" />
            </div>
            <div>
              <p className="text-[10px] text-slate-400 font-mono uppercase">Prepaid Balance</p>
              <p className="text-xs font-bold text-emerald-400 font-mono">
                ${wallet.balance.toFixed(2)}
              </p>
            </div>
          </div>
        )}

        {/* Logout */}
        <button
          onClick={logout}
          title="Disconnect tenant session"
          className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition border border-transparent hover:border-rose-500/20"
        >
          <LogOut className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
};
