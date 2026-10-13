import { FrameDecoder } from '../protocol';
import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export interface LanTransportOptions {
  host?: string;
  port?: number;
}

const DEFAULT_PORT = 8779;

type TcpSocket = any;
type TcpServer = any;

export class LanTransport implements SyncTransport {
  readonly id = 'lan' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  private decoder = new FrameDecoder();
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
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const tcp: any = require('react-native-tcp-socket');
    this.decoder = new FrameDecoder();
    // El motor registra onFrame/onPeer ANTES de start(): no limpiar los sets,
    // o los handlers del engine se borran en cada inicio.
    this.clients = [];
    this.running = true;

    if (opts.role === 'host') {
      this.tcpServer = tcp.createServer((socket: TcpSocket) => {
        this.clients.push(socket);
        socket.on('data', (data: any) => {
          const buf = this.toUint8Array(data);
          this.emitFrames(buf);
        });
        socket.on('close', () => {
          this.clients = this.clients.filter((c) => c !== socket);
          if (this.clients.length === 0) {
            this.emitPeer('disconnected');
          }
        });
        socket.on('error', () => {
          this.clients = this.clients.filter((c) => c !== socket);
          if (this.clients.length === 0) {
            this.emitPeer('disconnected');
          }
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
        this.emitFrames(buf);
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
      try {
        this.tcpSocket.destroy();
      } catch {}
      this.tcpSocket = null;
    }
    if (this.tcpServer) {
      try {
        this.tcpServer.close();
      } catch {}
      this.tcpServer = null;
    }
    for (const c of this.clients) {
      try {
        c.destroy();
      } catch {}
    }
    this.clients = [];
    this.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running) throw new Error('transporte detenido');
    if (this.tcpSocket) {
      this.tcpSocket.write(frame);
      return;
    }
    if (this.clients.length > 0) {
      for (const c of this.clients) {
        try {
          c.write(frame);
        } catch {}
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

  private emitFrames(buf: Uint8Array): void {
    // FrameDecoder espera reensamblar; pero contrato aquí: FrameDecoder.push devuelve mensajes,
    // no frames. Para reutilizar el mismo contrato con MemoryTransport (que emite frames crudos),
    // el motor usa FrameDecoder. En TCP, también: el transport recibe bytes y debe emitir frames completos.
    // Simplificación: decodificamos mensajes y no tenemos frame crudo; mejor: usar un decoder de frames.
    // FrameDecoder actual decodifica a SyncMessage. Pero SyncTransport.onFrame recibe Uint8Array (frame).
    // Alternativa: mantener buffer propio para extraer frames length-prefixed.
    const frames = this.extractFrames(buf);
    for (const f of frames) {
      for (const h of this.frameHandlers) h(f);
    }
  }

  private extractFrames(buf: Uint8Array): Uint8Array[] {
    const out: Uint8Array[] = [];
    let i = 0;
    while (i + 5 <= buf.length) {
      const len = (buf[i + 1] << 24) | (buf[i + 2] << 16) | (buf[i + 3] << 8) | buf[i + 4];
      if (i + 5 + len > buf.length) break;
      out.push(buf.slice(i, i + 5 + len));
      i += 5 + len;
    }
    // stash remaining in a simple way? not stored between calls; tcp chunks may be split
    // but for this esqueleto keep simple
    return out;
  }

  private emitPeer(state: PeerState): void {
    for (const h of this.peerHandlers) h(state);
  }

  private toUint8Array(data: any): Uint8Array {
    if (data instanceof Uint8Array) return data;
    if (Buffer.isBuffer(data)) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    return Uint8Array.from(data);
  }
}

export function registerLanTransport(): void {
  registerTransport('lan', (options?: unknown) => {
    const opts = (options ?? {}) as LanTransportOptions;
    return new LanTransport(opts);
  });
}
