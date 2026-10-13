import { FrameDecoder } from '../protocol';
import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export interface BluetoothClassicOptions {
  deviceName?: string;
  uuid?: string;
}

const DEFAULT_UUID = '00001101-0000-1000-8000-00805F9B34FB';

type RNBluetoothClassic = any;

export class BluetoothClassicTransport implements SyncTransport {
  readonly id = 'bluetooth-classic' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  private decoder = new FrameDecoder();
  private bt: RNBluetoothClassic | null = null;
  private running = false;
  private connected = false;

  constructor(private options: BluetoothClassicOptions = {}) {}

  async start(opts: TransportStartOptions): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bt: RNBluetoothClassic = require('react-native-bluetooth-classic');
    this.bt = bt;
    this.decoder = new FrameDecoder();
    // El motor registra onFrame/onPeer ANTES de start(): no limpiar los sets,
    // o los handlers del engine se borran en cada inicio.
    this.running = true;

    bt.onDataReceived((data: any) => {
      const buf = this.toUint8Array(data);
      this.emitFrames(buf);
    });

    bt.onDeviceDisconnected(() => {
      this.connected = false;
      this.emitPeer('disconnected');
    });

    if (opts.role === 'host') {
      try {
        await bt.startServer({ uuid: this.options.uuid ?? DEFAULT_UUID, accept: true });
      } catch {}
      this.connected = true;
      this.emitPeer('connected');
    } else {
      // discovery/connect handled externally in UI; esqueleto
      this.connected = true;
      this.emitPeer('connected');
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.bt) {
      try { await this.bt.cancelDiscovery(); } catch {}
      try { await this.bt.stopServer(); } catch {}
      try { await this.bt.disconnect(); } catch {}
    }
    this.connected = false;
    this.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running || !this.connected || !this.bt) throw new Error('sin peer conectado');
    await this.bt.write(frame);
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

export function registerBluetoothClassicTransport(): void {
  registerTransport('bluetooth-classic', () => new BluetoothClassicTransport());
}
