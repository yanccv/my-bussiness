import type { Action, EntityType } from './types';

/**
 * v2: el stream de OPS es paginado. `OPS` lleva `hasMore` y el receptor pide
 * el siguiente lote con otro `PULL`. En v1 el emisor mandaba un unico lote y
 * se acababa: con mas de `maxBatch` ops (55 clientes + areas + slots) el par
 * recibia solo las primeras 100 y el resto nunca viajaba.
 *
 * v2 tambien cambia la respuesta a `PULL` cuando no hay nada que enviar: pasa
 * a ser un `OPS` vacio con `hasMore=false` (fin de stream) en lugar de un `ACK`.
 * Asi el `ACK` significa siempre una sola cosa: "aplique tus ops hasta seq X".
 */
export const PROTOCOL_VERSION = 2;

const HEADER_BYTES = 5; // flags (u8) + longitud (u32 big-endian)
const FLAG_COMPRESSED = 0b1;

/** Un frame no puede exceder este tamano; evita reservar memoria por un header corrupto. */
export const MAX_FRAME_BYTES = 16 * 1024 * 1024;

export type Compressor = (data: Uint8Array) => Uint8Array;
export type Decompressor = (data: Uint8Array) => Uint8Array;

/** Representacion de una operacion del outbox en el cable. */
export interface OutboxOp {
  operationId: string;
  originDeviceId: string;
  entityType: EntityType;
  entityId: string;
  action: Action;
  payload: unknown;
  seq: number;
}

export interface HelloMessage {
  type: 'HELLO';
  protocolVersion: number;
  schemaVersion: number;
  deviceId: string;
  appVersion: string;
}

export interface HelloAckMessage {
  type: 'HELLO_ACK';
  protocolVersion: number;
  schemaVersion: number;
  deviceId: string;
  appVersion: string;
}

export interface PullMessage {
  type: 'PULL';
  fromSeq: number;
}

export interface OpsMessage {
  type: 'OPS';
  ops: OutboxOp[];
  /**
   * true = el emisor tiene mas ops para este par despues de este lote, y
   * espera un `PULL` de continuacion. false = este fue el ultimo lote.
   * Un `OPS` vacio con `hasMore=false` significa "no tengo nada para vos".
   */
  hasMore?: boolean;
}

export interface AckMessage {
  type: 'ACK';
  appliedThroughSeq: number;
}

export interface ByeMessage {
  type: 'BYE';
  reason: string;
}

export type SyncMessage =
  | HelloMessage
  | HelloAckMessage
  | PullMessage
  | OpsMessage
  | AckMessage
  | ByeMessage;

const MESSAGE_TYPES = new Set(['HELLO', 'HELLO_ACK', 'PULL', 'OPS', 'ACK', 'BYE']);

export function isProtocolCompatible(remoteProtocolVersion: number): boolean {
  return remoteProtocolVersion === PROTOCOL_VERSION;
}

function assertMessage(value: unknown): SyncMessage {
  if (typeof value !== 'object' || value === null) throw new Error('mensaje de sync invalido');
  const type = (value as { type?: unknown }).type;
  if (typeof type !== 'string' || !MESSAGE_TYPES.has(type)) {
    throw new Error(`tipo de mensaje desconocido: ${String(type)}`);
  }
  return value as SyncMessage;
}

export function encodeMessage(message: SyncMessage, compress?: Compressor): Uint8Array {
  let body: Uint8Array = new TextEncoder().encode(JSON.stringify(message));
  let flags = 0;
  if (compress) {
    body = compress(body);
    flags |= FLAG_COMPRESSED;
  }
  if (body.length > MAX_FRAME_BYTES) throw new Error(`frame demasiado grande: ${body.length}`);
  const frame = new Uint8Array(HEADER_BYTES + body.length);
  frame[0] = flags;
  new DataView(frame.buffer).setUint32(1, body.length, false);
  frame.set(body, HEADER_BYTES);
  return frame;
}

/**
 * Reensambla mensajes de un stream. Un chunk de transporte puede no coincidir
 * con los limites de frame (BLE/BT tienen MTU chico), asi que se acumula y se
 * extraen solo los frames completos.
 */
export class FrameDecoder {
  private buffer: Uint8Array<ArrayBufferLike> = new Uint8Array(0);

  constructor(private readonly decompress?: Decompressor) {}

  push(chunk: Uint8Array): SyncMessage[] {
    this.buffer = concat(this.buffer, chunk);
    const messages: SyncMessage[] = [];
    let offset = 0;

    while (this.buffer.length - offset >= HEADER_BYTES) {
      const view = new DataView(this.buffer.buffer, this.buffer.byteOffset + offset, HEADER_BYTES);
      const flags = this.buffer[offset];
      const length = view.getUint32(1, false);
      if (length > MAX_FRAME_BYTES) throw new Error(`frame demasiado grande: ${length}`);
      if (this.buffer.length - offset - HEADER_BYTES < length) break;

      const raw = this.buffer.subarray(offset + HEADER_BYTES, offset + HEADER_BYTES + length);
      const body = flags & FLAG_COMPRESSED ? this.decompressBody(raw) : raw;
      messages.push(assertMessage(JSON.parse(new TextDecoder().decode(body))));
      offset += HEADER_BYTES + length;
    }

    this.buffer = this.buffer.subarray(offset);
    return messages;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
  }

  private decompressBody(raw: Uint8Array): Uint8Array {
    if (!this.decompress) throw new Error('frame comprimido sin decompressor');
    return this.decompress(raw);
  }
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length === 0) return b;
  const merged = new Uint8Array(a.length + b.length);
  merged.set(a, 0);
  merged.set(b, a.length);
  return merged;
}
