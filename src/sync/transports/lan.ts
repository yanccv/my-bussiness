import { type SyncMessage, type OutboxOp, FrameDecoder, encodeMessage } from '../protocol';
import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export type LanRole = 'host' | 'client';

export interface LanTransportOptions {
  host?: string;
  port?: number;
  // tcp socket instance will be created via react-native-tcp-socket
}

const DEFAULT_PORT = 8779;

type TcpSocket = any;
type TcpServer = any;

export class LanTransport implements SyncTransport {
  readonly id = 'lan' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  private decoder: FrameDecoder = new FrameDecoder();
  private tcpSocket: TcpSocket | null = null;
  private tcpServer: TcpServer | null = null;
  private clients: TcpSocket[] = [];
  private running = false;
  private options: Required<LanTransportOptions>;

  constructor(options: LanTransportOptions = {}) {
    this.options = {
      host: options.host ?? '0.0.0.0',
      port: options.port ?? DEFAULT_PORT,
    };
  }

  async start(opts: TransportStartOptions): Promise<void> {
    const tcp: any = require('react-native-tcp-socket');
    this.decoder = new FrameDecoder();
    this.frameHandlers.clear();
    this.peerHandlers.clear();
    this.clients = [];
    this.running = true;

    if (opts.role === 'host') {
      this.tcpServer = tcp.createServer((socket: TcpSocket) => {
        this.clients.push(socket);
        socket.on('data', (data: any) => {
          const buf = this.toUint8Array(data);
          for (const msg of this.decoder.push(buf)) {
            // emit frame back by re-encoding? easier: push raw frames
          }
          // push raw frames: we don't have msg->frame here; but frames come in via send() caller uses encodeMessage
        });
        socket.on('close', () => {
          this.clients = this.clients.filter((c) => c !== socket);
          if (this.clients.length === 0) this.emitPeer('disconnected');
        });
        this.emitPeer('connected');
      });
      this.tcpServer.listen({ port: this.options.port, host: this.options.host }, () => {});
    } else {
      this.tcpSocket = tcp.createConnection({ host: this.options.host, port: this.options.port }, () => {
        this.emitPeer('connected');
      });
      this.tcpSocket.on('data', (data: any) => {
        const buf = this.toUint8Array(data);
        for (const f of this.decoder.push(buf)) {
          // no-op
        }
      });
      this.tcpSocket.on('close', () => {
        this.emitPeer('disconnected');
      });
      this.tcpSocket.on('error', () => {
        this.emitPeer('disconnected');
      });
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.tcpSocket) {
      try { this.tcpSocket.destroy(); } catch {}
      this.tcpSocket = null;
    }
    if (this.tcpServer) {
      try { this.tcpServer.close(); } catch {}
      this.tcpServer = null;
    }
    this.clients.forEach((c) => {
      try { c.destroy(); } catch {}
    });
    this.clients = [];
    this.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running) throw new Error('transporte detenido');
    if (this.tcpSocket) {
      this.tcpSocket.write(frame);
      return;
    }
    if (this.clients.length) {
      for (const c of this.clients) {
        try { c.write(frame); } catch {}
      }
      return;
    }
    throw new Error('sin peer conectado');
  }

  onFrame(handler: (frame: Uint8Array) => void): () => void {
    this.frameHandlers.add(handler);
    return () => this.frameHandlers.delete(handler);
  }

  onPeer(handler: (state: PeerState) => void): () => void {
    this.peerHandlers.add(handler);
    return () => this.peerHandlers.delete(handler);
  }

  private emitPeer(state: PeerState): void {
    for (const h of this.peerHandlers) h(state);
  }

  private toUint8Array(data: any): Uint8Array {
    if (data instanceof Uint8Array) return data;
    if (Buffer.isBuffer(data)) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    // try to coerce
    return Uint8Array.from(data);
  }
}

export function registerLanTransport(): void {
  registerTransport('lan', () => new LanTransport());
}
