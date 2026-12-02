import React from 'react';
import {
  LayoutDashboard,
  Receipt,
  BarChart3,
  KeyRound,
  FileText,
  ShieldCheck,
  Server,
  Layers,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';

export type TabType = 'dashboard' | 'ledger' | 'analytics' | 'keys' | 'audit' | 'invoice';

interface SidebarProps {
  activeTab: TabType;
  onSelectTab: (tab: TabType) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelectTab }) => {
  const { currentTenant } = useTenant();

  const navItems: { id: TabType; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Overview & Meter', icon: LayoutDashboard },
    { id: 'ledger', label: 'Billing Ledger (ACID)', icon: Receipt },
    { id: 'analytics', label: 'Spend & Benchmark', icon: BarChart3 },
    { id: 'keys', label: 'Developer & RSA Keys', icon: KeyRound },
    { id: 'audit', label: 'Audit Trail (Traces)', icon: ShieldCheck },
    { id: 'invoice', label: 'Invoices & Reports', icon: FileText },
  ];

  return (
    <aside className="w-64 border-r border-slate-800 bg-[#0E1526]/50 flex flex-col justify-between shrink-0 min-h-[calc(100vh-4rem)] p-4">
      <div className="space-y-6">
        {/* Tenant Cluster Badge */}
        {currentTenant && (
          <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1.5">
            <div className="flex items-center gap-2 text-indigo-400">
              <Server className="w-4 h-4" />
              <span className="text-[11px] font-mono font-bold tracking-wider uppercase">
                Isolated Cluster
              </span>
            </div>
            <div className="text-xs font-mono text-slate-200 truncate font-semibold">
              ledgerguard_{currentTenant.tenantId}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
              <span>ReplicaSet WiredTiger</span>
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/60'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Security Architecture Box */}
      <div className="p-3.5 rounded-xl bg-gradient-to-br from-slate-950 to-indigo-950/30 border border-indigo-500/20 text-xs space-y-2">
        <div className="flex items-center gap-2 text-indigo-300 font-semibold">
          <Layers className="w-4 h-4" />
          <span>Zero-Knowledge Specs</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed font-mono">
          Strict runtime DB isolation, Redis Redlock concurrency, RSA-256 payload signatures, and ACID transactions.
        </p>
      </div>
    </aside>
  );
};
