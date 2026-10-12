import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';

/** Iconos de la barra inferior. Los nombres son de MaterialCommunityIcons. */
const ICONOS: Record<string, ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  ventas: 'cash-register',
  productos: 'package-variant-closed',
  clientes: 'account-group',
  areas: 'map-marker-multiple',
  promociones: 'tag-multiple',
  morosos: 'account-alert',
  reportes: 'chart-bar',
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
      <Tabs.Screen name="productos" options={{ title: 'Productos' }} />
      <Tabs.Screen name="clientes" options={{ title: 'Clientes' }} />
      <Tabs.Screen name="areas" options={{ title: 'Áreas' }} />
      <Tabs.Screen name="promociones" options={{ title: 'Promociones' }} />
      <Tabs.Screen name="morosos" options={{ title: 'Morosos' }} />
      <Tabs.Screen name="reportes" options={{ title: 'Reportes', headerShown: false }} />
    </Tabs>
  );
}
