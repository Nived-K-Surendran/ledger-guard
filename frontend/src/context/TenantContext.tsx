import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api';
import { subscribeToTenant } from '../services/socketClient';
import { Tenant, Wallet, ToastMessage, LedgerEntry } from '../types';

interface TenantContextType {
  currentTenant: Tenant | null;
  wallet: Wallet | null;
  token: string | null;
  isAuthenticated: boolean;
  tenantsList: Tenant[];
  toasts: ToastMessage[];
  login: (tenantId: string, email?: string) => Promise<void>;
  registerNewTenant: (tenantId: string, name: string, plan: 'starter' | 'growth' | 'enterprise') => Promise<void>;
  logout: () => void;
  refreshWallet: () => Promise<void>;
  refreshTenants: () => Promise<void>;
  addToast: (type: ToastMessage['type'], title: string, message: string) => void;
  removeToast: (id: string) => void;
}

const TenantContext = createContext<TenantContextType | undefined>(undefined);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentTenant, setCurrentTenant] = useState<Tenant | null>(() => {
    const saved = localStorage.getItem('ledgerguard_tenant');
    return saved ? JSON.parse(saved) : null;
  });
  const [wallet, setWallet] = useState<Wallet | null>(() => {
    const saved = localStorage.getItem('ledgerguard_wallet');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('ledgerguard_token');
  });
  const [tenantsList, setTenantsList] = useState<Tenant[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: ToastMessage['type'], title: string, message: string) => {
    const id = 'toast_' + Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, title, message }]);

    // Auto-remove after 6 seconds
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshTenants = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/auth/tenants');
      if (res.data?.success) {
        setTenantsList(res.data.tenants);
      }
    } catch (err) {
      console.warn('Failed to fetch tenant list:', err);
    }
  }, []);

  const refreshWallet = useCallback(async () => {
    if (!token) return;
    try {
      const res = await apiClient.get('/api/ledger/wallet');
      if (res.data?.success && res.data.wallet) {
        setWallet(res.data.wallet);
        localStorage.setItem('ledgerguard_wallet', JSON.stringify(res.data.wallet));
      }
    } catch (err) {
      console.warn('Failed to refresh wallet:', err);
    }
  }, [token]);

  const login = async (tenantId: string, email?: string) => {
    try {
      const res = await apiClient.post('/api/auth/login', { tenantId, email });
      if (res.data?.success) {
        const receivedToken = res.data.token;
        const tenantData = res.data.tenant;
        setToken(receivedToken);
        setCurrentTenant(tenantData);
        localStorage.setItem('ledgerguard_token', receivedToken);
        localStorage.setItem('ledgerguard_tenant', JSON.stringify(tenantData));

        addToast('success', 'Authentication Successful', `Switched to isolated cluster: ledgerguard_${tenantData.tenantId}`);
        await refreshWallet();
        await refreshTenants();
      }
    } catch (err: unknown) {
      const errorObj = err as { response?: { data?: { error?: string } } };
      const msg = errorObj.response?.data?.error || 'Login failed';
      addToast('error', 'Login Failed', msg);
      throw err;
    }
  };

  const registerNewTenant = async (tenantId: string, name: string, plan: 'starter' | 'growth' | 'enterprise') => {
    try {
      const res = await apiClient.post('/api/auth/register', { tenantId, name, plan });
      if (res.data?.success) {
        addToast('success', 'Cluster Provisioned', `New isolated DB ledgerguard_${tenantId} created with RSA-256 keys.`);
        await refreshTenants();
        await login(tenantId);
      }
    } catch (err: unknown) {
      const errorObj = err as { response?: { data?: { error?: string } } };
      const msg = errorObj.response?.data?.error || 'Tenant registration failed';
      addToast('error', 'Registration Failed', msg);
      throw err;
    }
  };

  const logout = () => {
    setToken(null);
    setCurrentTenant(null);
    setWallet(null);
    localStorage.removeItem('ledgerguard_token');
    localStorage.removeItem('ledgerguard_tenant');
    localStorage.removeItem('ledgerguard_wallet');
    addToast('info', 'Logged Out', 'Tenant session terminated safely.');
  };

  // Initial load
  useEffect(() => {
    refreshTenants();
    if (token) {
      refreshWallet();
    }
  }, [token, refreshTenants, refreshWallet]);

  // Real-time WebSocket connection to active tenant's room
  useEffect(() => {
    if (!currentTenant?.tenantId) return;

    const unsubscribe = subscribeToTenant(currentTenant.tenantId, {
      onLedgerUpdate: (data: unknown) => {
        const payload = data as { type?: string; ledgerEntry?: LedgerEntry; balance?: number };
        if (payload.balance !== undefined && wallet) {
          setWallet((prev) => (prev ? { ...prev, balance: payload.balance! } : null));
        }
        if (payload.ledgerEntry) {
          addToast(
            'success',
            'Live ACID Transaction Committed',
            `Debited $${payload.ledgerEntry.amount.toFixed(2)} for ${payload.ledgerEntry.serviceCategory} (${payload.ledgerEntry.eventId})`
          );
        }
      },
      onLedgerRollback: (data: unknown) => {
        const payload = data as { amount?: number; reason?: string };
        addToast(
          'error',
          'Transaction Rolled Back (ACID Guard)',
          `Rollback triggered: ${payload.reason || 'Database operation aborted'}. Wallet balance preserved.`
        );
      },
      onWalletUpdate: (data: unknown) => {
        const payload = data as { balance?: number; allocatedQuota?: number };
        setWallet((prev) => (prev ? { ...prev, ...payload } : null));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [currentTenant?.tenantId, addToast, wallet]);

  return (
    <TenantContext.Provider
      value={{
        currentTenant,
        wallet,
        token,
        isAuthenticated: Boolean(token && currentTenant),
        tenantsList,
        toasts,
        login,
        registerNewTenant,
        logout,
        refreshWallet,
        refreshTenants,
        addToast,
        removeToast,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export const useTenant = (): TenantContextType => {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
};
