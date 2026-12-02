import { Server as SocketIOServer } from 'socket.io';
import { logger } from '../utils/logger.js';

let ioInstance: SocketIOServer | null = null;

export class SocketService {
  static init(io: SocketIOServer): void {
    ioInstance = io;

    io.on('connection', (socket) => {
      logger.info('WebSocket client connected:', { socketId: socket.id });

      // Join tenant room
      socket.on('join_tenant', (tenantId: string) => {
        if (tenantId && typeof tenantId === 'string') {
          const room = `tenant:${tenantId.toLowerCase()}`;
          socket.join(room);
          logger.info(`Socket [${socket.id}] joined room [${room}]`);
          socket.emit('joined_room', { room, timestamp: Date.now() });
        }
      });

      socket.on('disconnect', () => {
        logger.info('WebSocket client disconnected:', { socketId: socket.id });
      });
    });
  }

  static getIO(): SocketIOServer | null {
    return ioInstance;
  }

  /**
   * Broadcasts a committed ledger transaction to all connected clients in the tenant's room
   */
  static emitLedgerEvent(tenantId: string, eventName: string, payload: unknown): void {
    if (!ioInstance) return;
    const room = `tenant:${tenantId.toLowerCase()}`;
    ioInstance.to(room).emit(eventName, payload);
    logger.debug(`Broadcasted [${eventName}] to [${room}]`);
  }
}
