import { NativeModule, requireNativeModule } from 'expo';

declare class DiscoverableModule extends NativeModule<{}> {
  /**
   * Muestra el diálogo del sistema para volver el equipo descubrible por
   * Bluetooth. Resuelve con la duración concedida en segundos, o 0 si el
   * usuario rechazó.
   */
  requestDiscoverable(seconds: number): Promise<number>;

  /**
   * Nombre y dirección MAC del adaptador Bluetooth local. La MAC puede venir
   * vacía si el sistema no la expone a la app.
   */
  getAdapterInfo(): Promise<{ name: string; address: string }>;
}

export default requireNativeModule<DiscoverableModule>('Discoverable');
