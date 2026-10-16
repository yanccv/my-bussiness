import { FrameDecoder } from '../protocol';
import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export interface LanTransportOptions {
  host?: string;
  port?: number;
}

const DEFAULT_PORT = 8779;
const MAX_FRAME_BYTES = 16 * 1024 * 1024;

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
  private pendingBuf = new Uint8Array(0);
  private socketReady = false;
  private queuedWrites: Uint8Array[] = [];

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
    this.clients = [];
    this.running = true;
    this.pendingBuf = new Uint8Array(0);
    this.socketReady = false;
    this.queuedWrites = [];

    if (opts.role === 'host') {
      this.tcpServer = tcp.createServer((socket: TcpSocket) => {
        this.clients.push(socket);
        this.log(`[lan] cliente conectado (clients=${this.clients.length})`);
        socket.on('data', (data: any) => {
          const buf = this.toUint8Array(data);
          this.emitFrames(buf);
        });
        socket.on('close', () => {
          this.clients = this.clients.filter((c) => c !== socket);
          this.log(`[lan] cliente cerrado (clients=${this.clients.length})`);
          if (this.clients.length === 0) {
            this.emitPeer('disconnected');
          }
        });
        socket.on('error', (err: any) => {
          this.log(`[lan] error en cliente: ${this.errMsg(err)}`);
          this.clients = this.clients.filter((c) => c !== socket);
          if (this.clients.length === 0) {
            this.emitPeer('disconnected');
          }
        });
        this.emitPeer('connected');
      });
      this.tcpServer.on('listening', () => {
        this.log(`[lan] servidor escuchando en ${this.options.host}:${this.options.port}`);
      });
      this.tcpServer.on('error', (err: any) => {
        this.log(`[lan] ERROR del servidor: ${this.errMsg(err)}`);
      });
      this.tcpServer.listen({ port: this.options.port, host: this.options.host }, () => {});
      this.log(`[lan] listen() invocado en ${this.options.host}:${this.options.port}`);
    } else {
      this.log(`[lan] conectando a ${this.options.host}:${this.options.port}`);
      this.tcpSocket = tcp.createConnection({ host: this.options.host, port: this.options.port }, () => {
        this.log('[lan] conexión establecida');
        this.socketReady = true;
        this.flushWrites();
        this.emitPeer('connected');
      });
      this.tcpSocket.on('data', (data: any) => {
        const buf = this.toUint8Array(data);
        this.emitFrames(buf);
      });
      this.tcpSocket.on('close', () => {
        this.log('[lan] conexión cerrada');
        this.emitPeer('disconnected');
      });
      this.tcpSocket.on('error', (err: any) => {
        this.log(`[lan] ERROR de conexión: ${this.errMsg(err)}`);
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
    this.pendingBuf = new Uint8Array(0);
    this.socketReady = false;
    this.queuedWrites = [];
    this.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running) throw new Error('transporte detenido');
    if (this.tcpSocket) {
      // react-native-tcp-socket lanza 'Socket is closed.' si se escribe antes de
      // que la conexión se establezca. Encolamos y reenviamos al conectar.
      if (!this.socketReady) {
        this.queuedWrites.push(frame);
        return;
      }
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

  private flushWrites(): void {
    const queued = this.queuedWrites;
    this.queuedWrites = [];
    for (const frame of queued) {
      try {
        this.tcpSocket?.write(frame);
      } catch (e) {
        this.log(`[lan] error al reenviar frame encolado: ${this.errMsg(e)}`);
      }
    }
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
    const merged = this.concat(this.pendingBuf, buf);
    const data = merged;
    const out: Uint8Array[] = [];
    let i = 0;
    while (i + 5 <= data.length) {
      const len = (data[i + 1] << 24) | (data[i + 2] << 16) | (data[i + 3] << 8) | data[i + 4];
      if (len > MAX_FRAME_BYTES) break;
      if (i + 5 + len > data.length) break;
      out.push(data.slice(i, i + 5 + len));
      i += 5 + len;
    }
    this.pendingBuf = data.slice(i);
    for (const f of out) {
      for (const h of this.frameHandlers) h(f);
    }
  }

  private concat(a: Uint8Array, b: Uint8Array): Uint8Array {
    if (a.length === 0) return b;
    const merged = new Uint8Array(a.length + b.length);
    merged.set(a, 0);
    merged.set(b, a.length);
    return merged;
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

  private log(msg: string): void {
    console.log(msg);
  }

  private errMsg(err: any): string {
    if (!err) return 'error desconocido';
    if (typeof err === 'string') return err;
    return `${err.message ?? ''} ${err.code ?? ''}`.trim() || JSON.stringify(err);
  }
}

export function registerLanTransport(): void {
  registerTransport('lan', (options?: unknown) => {
    const opts = (options ?? {}) as LanTransportOptions;
    return new LanTransport(opts);
  });
}
