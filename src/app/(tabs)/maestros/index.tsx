import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface Acceso {
  titulo: string;
  descripcion: string;
  icono: keyof typeof MaterialCommunityIcons.glyphMap;
  ruta: string;
}

const ACCESOS: Acceso[] = [
  {
    titulo: 'Productos',
    descripcion: 'Catálogo, precios, imágenes y nombre corto',
    icono: 'package-variant-closed',
    ruta: '/maestros/productos',
  },
  {
    titulo: 'Clientes',
    descripcion: 'Compradores, datos de contacto y áreas asignadas',
    icono: 'account-group',
    ruta: '/maestros/clientes',
  },
  {
    titulo: 'Áreas',
    descripcion: 'Grupos de clientes (Cancha, Tareas, …)',
    icono: 'map-marker-multiple',
    ruta: '/maestros/areas',
  },
  {
    titulo: 'Promociones',
    descripcion: 'Descuentos y combos por producto',
    icono: 'tag-multiple',
    ruta: '/maestros/promociones',
  },
];

export default function MaestrosIndex() {
  return (
    <View style={styles.container}>
      <Text style={styles.titulo}>Maestros</Text>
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
