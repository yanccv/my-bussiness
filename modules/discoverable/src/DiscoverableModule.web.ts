import { registerWebModule, NativeModule } from 'expo';

// DiscoverableModule is not available on the web platform.
class DiscoverableModule extends NativeModule<{}> {
  async requestDiscoverable(_seconds: number): Promise<number> {
    return 0;
  }

  async getAdapterInfo(): Promise<{ name: string; address: string }> {
    return { name: '', address: '' };
  }
}

export default registerWebModule(DiscoverableModule, 'DiscoverableModule');
