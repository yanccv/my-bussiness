import { Stack } from 'expo-router';

export default function MaestrosLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Maestros' }} />
      <Stack.Screen name="productos" options={{ title: 'Productos' }} />
      <Stack.Screen name="clientes" options={{ title: 'Clientes' }} />
      <Stack.Screen name="areas" options={{ title: 'Áreas' }} />
      <Stack.Screen name="promociones" options={{ title: 'Promociones' }} />
    </Stack>
  );
}
