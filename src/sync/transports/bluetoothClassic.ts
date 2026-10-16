import { base64ToBytes, bytesToBase64 } from '@/lib/base64';
import type { PeerState, SyncTransport, TransportStartOptions } from '../transport';
import { registerTransport } from '../transport';

export interface BluetoothClassicOptions {
  address?: string;
  deviceName?: string;
  uuid?: string;
}

export interface DispositivoEmparejado {
  name: string;
  address: string;
}

/** Dispositivo hallado durante la búsqueda de cercanos (puede no estar emparejado). */
export interface DispositivoCercano {
  name: string;
  address: string;
  bonded: boolean;
}

/** Control de una búsqueda de dispositivos Bluetooth en curso. */
export interface BusquedaCercanos {
  detener(): Promise<void>;
  /** Resuelve cuando la búsqueda termina (por el adaptador o por `detener()`). */
  fin: Promise<void>;
}

/** Nombre y dirección MAC del adaptador Bluetooth local. */
export interface InfoBluetooth {
  name: string;
  address: string;
}

export const VISIBLE_SEGUNDOS = 300;

const DEFAULT_UUID = '00001101-0000-1000-8000-00805F9B34FB';
const MAX_FRAME_BYTES = 16 * 1024 * 1024;
// Holgado a propósito: si el dispositivo elegido aún no está emparejado, Android
// muestra el diálogo de emparejamiento durante el connect y el usuario debe aceptarlo.
const CONNECT_TIMEOUT_MS = 45000;
const DISCOVERY_TIMEOUT_MS = 20000;

type BluetoothClassicDevice = {
  name?: string;
  address: string;
  bonded?: boolean;
  write(data: string, encoding?: string): Promise<boolean>;
  onDataReceived(listener: (event: { data: string }) => void): { remove(): void };
  disconnect(): Promise<boolean>;
};

type BluetoothClassicModule = {
  isBluetoothEnabled(): Promise<boolean>;
  requestBluetoothEnabled(): Promise<boolean>;
  getBondedDevices(): Promise<BluetoothClassicDevice[]>;
  connectToDevice(address: string, options?: Record<string, unknown>): Promise<BluetoothClassicDevice>;
  accept(options: Record<string, unknown>): Promise<BluetoothClassicDevice>;
  cancelAccept(): Promise<boolean>;
  startDiscovery(): Promise<BluetoothClassicDevice[]>;
  cancelDiscovery(): Promise<boolean>;
  onDeviceDiscovered(listener: (event: { device: BluetoothClassicDevice }) => void): { remove(): void };
  onDeviceDisconnected(listener: (event: { device: { address?: string } }) => void): { remove(): void };
};

function cargarModulo(): BluetoothClassicModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod: any = require('react-native-bluetooth-classic');
  const bt: BluetoothClassicModule = mod?.default ?? mod;
  if (!bt || typeof bt.accept !== 'function') {
    throw new Error('react-native-bluetooth-classic no está disponible');
  }
  return bt;
}

async function asegurarPermisos(extra: string[] = []): Promise<void> {
  // `react-native` se carga de forma perezosa para no romper el entorno de tests.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PermissionsAndroid, Platform }: any = require('react-native');
  if (Platform.OS !== 'android') return;
  const version = typeof Platform.Version === 'number' ? Platform.Version : 31;
  if (version < 31) return;
  const nombres = ['BLUETOOTH_CONNECT', ...extra];
  const permisos = nombres
    .map((n) => PermissionsAndroid.PERMISSIONS[n])
    .filter((p: unknown): p is string => typeof p === 'string');
  const resultado = await PermissionsAndroid.requestMultiple(permisos);
  const concedidos = permisos.every((p: string) => resultado[p] === PermissionsAndroid.RESULTS.GRANTED);
  if (!concedidos) {
    throw new Error('Permisos de Bluetooth denegados');
  }
}

/**
 * En Android 11 o anterior el descubrimiento Bluetooth exige el permiso de
 * ubicación en runtime; desde Android 12 se usa BLUETOOTH_SCAN.
 */
async function asegurarUbicacionParaDescubrir(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PermissionsAndroid, Platform }: any = require('react-native');
  if (Platform.OS !== 'android') return;
  const version = typeof Platform.Version === 'number' ? Platform.Version : 31;
  if (version >= 31) return;
  const permiso = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
  const resultado = await PermissionsAndroid.request(permiso);
  if (resultado !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error('Se necesita el permiso de ubicación para buscar dispositivos Bluetooth');
  }
}

/** Dispositivos ya emparejados (bonded), para elegir el par en la UI. */
export async function listarEmparejados(): Promise<DispositivoEmparejado[]> {
  const bt = cargarModulo();
  await asegurarPermisos();
  const devices = await bt.getBondedDevices();
  return devices
    .map((d) => ({ name: d.name?.trim() || d.address, address: d.address }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Inicia el descubrimiento Bluetooth (solo Android) y emite cada dispositivo
 * nuevo. La búsqueda dura lo que tarde el adaptador (~12 s) o hasta llamar a
 * `detener()`; devuelve un control para cancelarla.
 */
export async function iniciarBusquedaCercanos(
  onDispositivo: (d: DispositivoCercano) => void,
): Promise<BusquedaCercanos> {
  const bt = cargarModulo();
  await asegurarPermisos(['BLUETOOTH_SCAN']);
  await asegurarUbicacionParaDescubrir();
  if (!(await bt.isBluetoothEnabled())) {
    await bt.requestBluetoothEnabled();
  }

  const vistos = new Set<string>();
  const agregar = (device: BluetoothClassicDevice) => {
    const address = device?.address;
    if (!address || vistos.has(address)) return;
    vistos.add(address);
    onDispositivo({ name: device.name?.trim() || address, address, bonded: !!device.bonded });
  };

  const sub = bt.onDeviceDiscovered((event) => agregar(event.device));

  let activa = true;
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let finalizar: () => void = () => {};
  const fin = new Promise<void>((resolve) => {
    finalizar = resolve;
  });

  const detener = async () => {
    if (!activa) return;
    activa = false;
    if (temporizador) clearTimeout(temporizador);
    sub.remove();
    try {
      await bt.cancelDiscovery();
    } catch {}
    finalizar();
  };

  temporizador = setTimeout(() => {
    void detener();
  }, DISCOVERY_TIMEOUT_MS);

  void bt
    .startDiscovery()
    .then((devices) => {
      for (const d of devices) agregar(d);
    })
    .catch(() => {})
    .finally(() => {
      void detener();
    });

  return { detener, fin };
}

/**
 * Vuelve el equipo descubrible por Bluetooth para que el invitado lo vea en su
 * búsqueda. Usa el módulo nativo local `discoverable` (ACTION_REQUEST_DISCOVERABLE).
 * Resuelve con la duración concedida en segundos (0 si se rechazó el diálogo).
 */
export async function volverseVisible(segundos = VISIBLE_SEGUNDOS): Promise<number> {
  const bt = cargarModulo();
  await asegurarPermisos(['BLUETOOTH_ADVERTISE']);
  if (!(await bt.isBluetoothEnabled())) {
    await bt.requestBluetoothEnabled();
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod: any = require('../../../modules/discoverable/src/DiscoverableModule');
  const discoverable = mod?.default ?? mod;
  if (!discoverable || typeof discoverable.requestDiscoverable !== 'function') {
    throw new Error('El módulo de visibilidad Bluetooth no está disponible en este build');
  }
  return discoverable.requestDiscoverable(segundos);
}

/**
 * Nombre y dirección MAC del adaptador Bluetooth local, para que el invitado
 * pueda identificar este equipo al buscarlo. La MAC puede venir vacía si el
 * sistema no la expone a la app.
 */
export async function obtenerInfoBluetooth(): Promise<InfoBluetooth> {
  await asegurarPermisos();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod: any = require('../../../modules/discoverable/src/DiscoverableModule');
  const discoverable = mod?.default ?? mod;
  if (!discoverable || typeof discoverable.getAdapterInfo !== 'function') {
    throw new Error('El módulo de Bluetooth no está disponible en este build');
  }
  const info = await discoverable.getAdapterInfo();
  const name = typeof info?.name === 'string' ? info.name.trim() : '';
  const address = typeof info?.address === 'string' ? info.address.trim() : '';
  // Android 6+ no expone la MAC real a las apps: tanto Settings.Secure como
  // adapter.address devuelven este placeholder, que no sirve para identificar.
  const oculta = address === '' || address === '02:00:00:00:00:00';
  return { name: name || 'Desconocido', address: oculta ? '' : address };
}

export class BluetoothClassicTransport implements SyncTransport {
  readonly id = 'bluetooth-classic' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  private bt: BluetoothClassicModule | null = null;
  private device: BluetoothClassicDevice | null = null;
  private running = false;
  private socketReady = false;
  private pendingBuf = new Uint8Array(0);
  private queuedWrites: string[] = [];
  private dataSub: { remove(): void } | null = null;
  private disconnectSub: { remove(): void } | null = null;

  constructor(private options: BluetoothClassicOptions = {}) {}

  async start(opts: TransportStartOptions): Promise<void> {
    const bt = cargarModulo();
    this.bt = bt;
    this.running = true;
    this.socketReady = false;
    this.pendingBuf = new Uint8Array(0);
    this.queuedWrites = [];
    this.device = null;

    await asegurarPermisos();

    if (!(await bt.isBluetoothEnabled())) {
      await bt.requestBluetoothEnabled();
    }

    this.disconnectSub = bt.onDeviceDisconnected(() => {
      if (!this.running) return;
      this.socketReady = false;
      this.emitPeer('disconnected');
    });

    const uuid = this.options.uuid ?? DEFAULT_UUID;
    if (opts.role === 'host') {
      // El motor envía HELLO enseguida: `accept()` bloquea hasta que el
      // invitado se conecta, así que lo corremos en segundo plano y encolamos
      // la escritura hasta que el socket esté listo.
      void bt
        .accept({ uuid, charset: 'ascii', delimiter: '\n', connectionType: 'delimited' })
        .then((device) => this.activarDevice(device))
        .catch((e) => {
          console.log(`[bt] error al aceptar conexión: ${this.errMsg(e)}`);
          this.emitPeer('disconnected');
        });
    } else {
      const address = this.options.address ?? this.options.deviceName;
      if (!address) throw new Error('Bluetooth: falta el dispositivo destino');
      const device = await this.conectarConTimeout(bt, address, uuid);
      this.activarDevice(device);
    }
  }

  private async conectarConTimeout(
    bt: BluetoothClassicModule,
    address: string,
    uuid: string,
  ): Promise<BluetoothClassicDevice> {
    try {
      await bt.cancelDiscovery();
    } catch {}
    let timeout: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        bt.connectToDevice(address, { uuid, connectionType: 'delimited', delimiter: '\n', charset: 'ascii' }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error('timeout de conexión Bluetooth')), CONNECT_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  private activarDevice(device: BluetoothClassicDevice): void {
    if (!this.running) return;
    this.device = device;
    this.socketReady = true;
    this.dataSub = device.onDataReceived((event) => {
      const lineas = String(event?.data ?? '').split('\n');
      for (const linea of lineas) {
        const limpio = linea.trim();
        if (!limpio) continue;
        this.emitFrames(base64ToBytes(limpio));
      }
    });
    this.flushWrites();
    this.emitPeer('connected');
  }

  async stop(): Promise<void> {
    this.running = false;
    this.dataSub?.remove();
    this.dataSub = null;
    this.disconnectSub?.remove();
    this.disconnectSub = null;
    if (this.device) {
      try {
        await this.device.disconnect();
      } catch {}
      this.device = null;
    }
    if (this.bt) {
      try {
        await this.bt.cancelAccept();
      } catch {}
    }
    this.socketReady = false;
    this.pendingBuf = new Uint8Array(0);
    this.queuedWrites = [];
    this.emitPeer('disconnected');
  }

  async send(frame: Uint8Array): Promise<void> {
    if (!this.running) throw new Error('transporte detenido');
    const linea = `${bytesToBase64(frame)}\n`;
    if (!this.device || !this.socketReady) {
      this.queuedWrites.push(linea);
      return;
    }
    await this.device.write(linea, 'utf-8');
  }

  onFrame(handler: (frame: Uint8Array) => void): () => void {
    this.frameHandlers.add(handler);
    return () => this.frameHandlers.delete(handler);
  }

  onPeer(handler: (state: PeerState) => void): () => void {
    this.peerHandlers.add(handler);
    return () => this.peerHandlers.delete(handler);
  }

  private flushWrites(): void {
    const queued = this.queuedWrites;
    this.queuedWrites = [];
    for (const linea of queued) {
      void this.device?.write(linea, 'utf-8').catch((e) => {
        console.log(`[bt] error al reenviar frame encolado: ${this.errMsg(e)}`);
      });
    }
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

  private errMsg(err: any): string {
    if (!err) return 'error desconocido';
    if (typeof err === 'string') return err;
    return `${err.message ?? ''} ${err.code ?? ''}`.trim() || JSON.stringify(err);
  }
}

export function registerBluetoothClassicTransport(): void {
  registerTransport('bluetooth-classic', (options?: unknown) => {
    const opts = (options ?? {}) as BluetoothClassicOptions;
    return new BluetoothClassicTransport(opts);
  });
}
