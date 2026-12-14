import { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { logger } from '../utils/logger.js';

export class SocketService {
  private static io: SocketIOServer | null = null;

  static initialize(httpServer: HttpServer): SocketIOServer {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST'],
      },
    });

    this.io.on('connection', (socket: Socket) => {
      const tenantId = socket.handshake.query.tenantId;
      if (typeof tenantId === 'string' && tenantId.trim()) {
        const room = `tenant:${tenantId.trim().toLowerCase()}`;
        void socket.join(room);
        logger.info(`WebSocket client subscribed to room [${room}]`, { socketId: socket.id });
      }
    });

    return this.io;
  }

  static emitLedgerEvent(tenantId: string, event: string, payload: Record<string, unknown>): void {
    if (!this.io) return;
    const room = `tenant:${tenantId.trim().toLowerCase()}`;
    this.io.to(room).emit(event, payload);
  }
}