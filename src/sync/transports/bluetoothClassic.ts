import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export interface BluetoothClassicOptions {
  deviceName?: string;
  uuid?: string;
}

const DEFAULT_UUID = '00001101-0000-1000-8000-00805F9B34FB';
const MAX_FRAME_BYTES = 16 * 1024 * 1024;

type RNBluetoothClassic = any;

export class BluetoothClassicTransport implements SyncTransport {
  readonly id = 'bluetooth-classic' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  private bt: RNBluetoothClassic | null = null;
  private running = false;
  private connected = false;
  private pendingBuf = new Uint8Array(0);

  constructor(private options: BluetoothClassicOptions = {}) {}

  async start(opts: TransportStartOptions): Promise<void> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const bt: RNBluetoothClassic = require('react-native-bluetooth-classic');
    this.bt = bt;
    this.running = true;
    this.connected = false;
    this.pendingBuf = new Uint8Array(0);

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
    this.pendingBuf = new Uint8Array(0);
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
}

export function registerBluetoothClassicTransport(): void {
  registerTransport('bluetooth-classic', () => new BluetoothClassicTransport());
}
