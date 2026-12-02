import React, { useState } from 'react';
import { useTenant } from './context/TenantContext';
import { Navbar } from './components/Navbar';
import { Sidebar, TabType } from './components/Sidebar';
import { Login } from './components/Login';
import { Dashboard } from './components/Dashboard';
import { LedgerTable } from './components/LedgerTable';
import { AnalyticsCharts } from './components/AnalyticsCharts';
import { KeyManager } from './components/KeyManager';
import { AuditLogs } from './components/AuditLogs';
import { InvoiceModal } from './components/InvoiceModal';
import { ToastNotification } from './components/ToastNotification';
import { NewTenantModal } from './components/NewTenantModal';

export const App: React.FC = () => {
  const { isAuthenticated } = useTenant();
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [isNewTenantModalOpen, setIsNewTenantModalOpen] = useState<boolean>(false);

  return (
    <div className="min-h-screen bg-[#0B0F19] text-slate-100 flex flex-col font-sans">
      <ToastNotification />

      <NewTenantModal
        isOpen={isNewTenantModalOpen}
        onClose={() => setIsNewTenantModalOpen(false)}
      />

      {!isAuthenticated ? (
        <Login onOpenNewTenantModal={() => setIsNewTenantModalOpen(true)} />
      ) : (
        <div className="flex flex-col flex-1">
          <Navbar onOpenNewTenantModal={() => setIsNewTenantModalOpen(true)} />

          <div className="flex flex-1">
            <Sidebar activeTab={activeTab} onSelectTab={setActiveTab} />

            <main className="flex-1 p-8 overflow-y-auto max-w-7xl mx-auto w-full">
              {activeTab === 'dashboard' && <Dashboard />}
              {activeTab === 'ledger' && <LedgerTable />}
              {activeTab === 'analytics' && <AnalyticsCharts />}
              {activeTab === 'keys' && <KeyManager />}
              {activeTab === 'audit' && <AuditLogs />}
              {activeTab === 'invoice' && <InvoiceModal />}
            </main>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
