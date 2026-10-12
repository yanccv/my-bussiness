import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

/** Iconos de la barra inferior. Los nombres son de MaterialCommunityIcons. */
const ICONOS: Record<string, ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  ventas: 'cash-register',
  maestros: 'folder-cog',
  gastos: 'cash-minus',
  morosos: 'account-alert',
  reportes: 'chart-bar',
  ajustes: 'cog',
};

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={({ route }) => ({
        headerShown: true,
        tabBarIcon: ({ color, size }) => (
          <MaterialCommunityIcons name={ICONOS[route.name] ?? 'circle-outline'} color={color} size={size} />
        ),
      })}
    >
      <Tabs.Screen name="ventas" options={{ title: 'Ventas' }} />
      <Tabs.Screen name="maestros" options={{ title: 'Maestros', headerShown: false }} />
      <Tabs.Screen name="gastos" options={{ title: 'Gastos' }} />
      <Tabs.Screen name="morosos" options={{ title: 'Morosos' }} />
      <Tabs.Screen name="reportes" options={{ title: 'Reportes', headerShown: false }} />
      <Tabs.Screen name="ajustes" options={{ title: 'Ajustes', headerShown: false }} />
    </Tabs>
  );
}
