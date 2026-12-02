import { io, Socket } from 'socket.io-client';
import { API_BASE_URL } from './api';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_BASE_URL, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return socket;
}

export function subscribeToTenant(
  tenantId: string,
  callbacks: {
    onLedgerUpdate?: (data: unknown) => void;
    onLedgerRollback?: (data: unknown) => void;
    onWalletUpdate?: (data: unknown) => void;
  }
): () => void {
  const s = getSocket();

  const handleConnect = () => {
    s.emit('join_tenant', tenantId);
  };

  if (s.connected) {
    handleConnect();
  } else {
    s.on('connect', handleConnect);
  }

  if (callbacks.onLedgerUpdate) {
    s.on('ledger:updated', callbacks.onLedgerUpdate);
  }
  if (callbacks.onLedgerRollback) {
    s.on('ledger:rollback', callbacks.onLedgerRollback);
  }
  if (callbacks.onWalletUpdate) {
    s.on('wallet:updated', callbacks.onWalletUpdate);
  }

  return () => {
    s.off('connect', handleConnect);
    if (callbacks.onLedgerUpdate) s.off('ledger:updated', callbacks.onLedgerUpdate);
    if (callbacks.onLedgerRollback) s.off('ledger:rollback', callbacks.onLedgerRollback);
    if (callbacks.onWalletUpdate) s.off('wallet:updated', callbacks.onWalletUpdate);
  };
}
