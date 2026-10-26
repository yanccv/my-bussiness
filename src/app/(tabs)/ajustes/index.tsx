import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const ACCESOS = [
  {
    titulo: 'Reposición de inventario',
    descripcion: 'Sumar stock de los productos que se fabrican (no se compran)',
    icono: 'package-variant-plus' as const,
    ruta: '/ajustes/reposicion',
  },
  {
    titulo: 'Sincronización',
    descripcion: 'Sincronizar con otro dispositivo (LAN/Bluetooth)',
    icono: 'sync' as const,
    ruta: '/ajustes/sincronizacion',
  },
  {
    titulo: 'Respaldo',
    descripcion: 'Respaldar y programar copias de seguridad',
    icono: 'database-export' as const,
    ruta: '/ajustes/respaldo',
  },
  {
    titulo: 'Pérdidas',
    descripcion: 'Descontar mercancía dañada o consumida por un propietario',
    icono: 'package-variant-remove' as const,
    ruta: '/ajustes/perdidas',
  },
];

export default function AjustesIndex() {
  return (
    <View style={styles.container}>
      <Text style={styles.titulo}>Ajustes</Text>
      {ACCESOS.map((acceso) => (
        <Pressable
          key={acceso.ruta}
          style={styles.boton}
          onPress={() => router.push(acceso.ruta as never)}
        >
          <MaterialCommunityIcons name={acceso.icono} size={28} color="#111827" />
          <View style={styles.texto}>
            <Text style={styles.botonTitulo}>{acceso.titulo}</Text>
            <Text style={styles.botonDescripcion}>{acceso.descripcion}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={26} color="#9ca3af" />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12 },
  titulo: { fontSize: 20, fontWeight: '700' },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#f9fafb',
  },
  texto: { flex: 1 },
  botonTitulo: { fontSize: 16, fontWeight: '700' },
  botonDescripcion: { fontSize: 12, color: '#6b7280', marginTop: 2 },
});