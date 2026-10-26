import { Stack } from 'expo-router';

export default function AjustesLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Ajustes' }} />
      <Stack.Screen name="reposicion" options={{ title: 'Reposición de inventario' }} />
      <Stack.Screen name="sincronizacion" options={{ title: 'Sincronización' }} />
      <Stack.Screen name="respaldo" options={{ title: 'Respaldo' }} />
      <Stack.Screen name="perdidas" options={{ title: 'Pérdidas' }} />
    </Stack>
  );
}