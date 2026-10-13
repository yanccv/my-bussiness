import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { initDb } from '@/db/client';
import { initLanTransport } from '@/sync/transports/registerLan';
import { initBluetoothTransport } from '@/sync/transports/registerBt';

let bootError: string | null = null;

try {
  initDb();
  initLanTransport();
  initBluetoothTransport();
} catch (e) {
  bootError = e instanceof Error ? e.message : String(e);
}

export default function RootLayout() {
  if (bootError) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Error de base de datos</Text>
        <Text style={styles.message}>{bootError}</Text>
      </View>
    );
  }

  // KeyboardProvider es obligatorio: sin el, KeyboardAwareScrollView recibe un
  // contexto congelado (todos los handlers son NOOP) y nunca hace scroll, asi
  // que el teclado se come los campos aunque el componente sea el correcto.
  // Las props hay que pasarlas a mano porque isEdgeToEdge() mira los TurboModules
  // RNEdgeToEdge / DeviceInfo, que no estan instalados, y da false.
  // Con navigationBarTranslucent la libreria deja de restar los ~48dp de la barra
  // de 3 botones de la altura del teclado, que es lo que descuadraba los campos.
  return (
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </KeyboardProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 18, fontWeight: '700', color: '#b91c1c' },
  message: { fontSize: 14, color: '#374151', textAlign: 'center' },
});
