import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'expo-crypto': fileURLToPath(new URL('./src/test/expoCryptoStub.ts', import.meta.url)),
      'expo-modules-core': fileURLToPath(new URL('./src/test/expoModulesCoreStub.ts', import.meta.url)),
    },
  },
  define: {
    __DEV__: 'true',
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
