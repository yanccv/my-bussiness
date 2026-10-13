import { registerBluetoothClassicTransport } from './bluetoothClassic';

export function initBluetoothTransport(): void {
  registerBluetoothClassicTransport();
}
