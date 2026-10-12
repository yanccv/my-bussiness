import { Stack } from 'expo-router';

export default function ReportesLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: 'Reportes' }} />
      <Stack.Screen name="diario" options={{ title: 'Venta del día' }} />
      <Stack.Screen name="mensual" options={{ title: 'Venta del mes' }} />
      <Stack.Screen name="clientes" options={{ title: 'Ventas por cliente' }} />
    </Stack>
  );
}
