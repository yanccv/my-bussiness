export type TransportId = 'lan' | 'bluetooth-classic' | 'memory';

export type PeerState = 'connected' | 'disconnected';

export interface TransportStartOptions {
  role: 'host' | 'client';
  deviceId: string;
}

/**
 * Contrato minimo que un transporte debe cumplir. El motor de sync no conoce
 * TCP ni Bluetooth: solo envia/recibe frames (`protocol.encodeMessage`).
 */
export interface SyncTransport {
  readonly id: TransportId;
  start(opts: { role: 'host' | 'client'; deviceId: string }): Promise<void>;
  stop(): Promise<void>;
  send(frame: Uint8Array): Promise<void>;
  /**
   * Espera (con tope) a que las escrituras pendientes salgan del socket.
   * Opcional: los transports sin control de escritura (p.ej. memoria) no lo
   * implementan y el motor espera un pequeno margen fijo en su lugar.
   */
  drain?(timeoutMs?: number): Promise<void>;
  onFrame(handler: (frame: Uint8Array) => void): () => void;
  onPeer(handler: (state: PeerState) => void): () => void;
}

export type TransportFactory = (options?: unknown) => SyncTransport;

const registry = new Map<TransportId, TransportFactory>();

export function registerTransport(id: TransportId, factory: TransportFactory): void {
  registry.set(id, factory);
}

export function createTransport(id: TransportId, options?: unknown): SyncTransport {
  const factory = registry.get(id);
  if (!factory) throw new Error(`transporte no registrado: ${id}`);
  return factory(options);
}

export function listTransports(): TransportId[] {
  return [...registry.keys()];
}

/**
 * Transporte en memoria para tests: dos instancias enlazadas se entregan los
 * frames de forma sincrona. Evita hardware para probar el motor.
 */
export class MemoryTransport implements SyncTransport {
  readonly id: TransportId = 'memory';
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: 'connected' | 'disconnected') => void>();
  private peer: MemoryTransport | null = null;
  private running = false;

  static link(a: MemoryTransport, b: MemoryTransport): void {
    a.peer = b;
    b.peer = a;
  }

  async start(): Promise<void> {
    this.running = true;
    if (this.peer?.running) {
      this.emitPeer('connected');
      this.peer.emitPeer('connected');
    }
  }

  async stop(): Promise<void> {
    this.running = false;
    this.emitPeer('disconnected');
    this.peer?.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running) throw new Error('transporte detenido');
    if (!this.peer?.running) throw new Error('sin peer conectado');
    this.peer.emitFrame(frame);
  }

  onFrame(handler: (frame: Uint8Array) => void): () => void {
    this.frameHandlers.add(handler);
    return () => this.frameHandlers.delete(handler);
  }

  onPeer(handler: (state: 'connected' | 'disconnected') => void): () => void {
    this.peerHandlers.add(handler);
    return () => this.peerHandlers.delete(handler);
  }

  private emitFrame(frame: Uint8Array): void {
    for (const handler of this.frameHandlers) handler(frame);
  }

  private emitPeer(state: 'connected' | 'disconnected'): void {
    for (const handler of this.peerHandlers) handler(state);
  }
}
