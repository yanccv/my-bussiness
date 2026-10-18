import { MaterialCommunityIcons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useAsyncList } from '@/hooks/data';
import {
  borrarRespaldo,
  crearRespaldo,
  exportarRespaldo,
  guardarProgramacion,
  leerProgramacion,
  listarRespaldos,
  proximoRespaldoProgramado,
  restaurarRespaldo,
  type RespaldoInfo,
} from '@/services/respaldo';
import {
  PROGRAMACION_DEFECTO,
  RESPALDO_CONSERVAR,
  normalizarProgramacion,
  type ProgramacionRespaldo,
} from '@/services/respaldoPlan';

const DIAS = [
  { id: 0, nombre: 'Dom' },
  { id: 1, nombre: 'Lun' },
  { id: 2, nombre: 'Mar' },
  { id: 3, nombre: 'Mié' },
  { id: 4, nombre: 'Jue' },
  { id: 5, nombre: 'Vie' },
  { id: 6, nombre: 'Sáb' },
];

function fechaCorta(fecha: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  return (
    `${p2(fecha.getDate())}/${p2(fecha.getMonth() + 1)}/${fecha.getFullYear()}` +
    ` ${p2(fecha.getHours())}:${p2(fecha.getMinutes())}`
  );
}

function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export default function RespaldoScreen() {
  const [programacion, setProgramacion] = useState<ProgramacionRespaldo>(PROGRAMACION_DEFECTO);
  const [proximo, setProximo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ocupadoRef = useRef(false);

  const respaldosLoader = useCallback(() => Promise.resolve(listarRespaldos()), []);
  const { data: respaldos, reload: recargar } = useAsyncList<RespaldoInfo>(respaldosLoader);

  const recargarConfig = useCallback(async () => {
    try {
      const p = await leerProgramacion();
      setProgramacion(p);
      const fecha = await proximoRespaldoProgramado();
      setProximo(fecha ? fechaCorta(fecha) : null);
    } catch {
      // Sin base no hay configuracion que mostrar: se ve en las acciones.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void recargarConfig();
      void recargar();
    }, [recargar, recargarConfig]),
  );

  function actualizar(parche: Partial<ProgramacionRespaldo>) {
    const siguiente = normalizarProgramacion({ ...programacion, ...parche });
    setProgramacion(siguiente);
    void guardarProgramacion(siguiente)
      .then(recargarConfig)
      .catch((e) => Alert.alert('No se pudo guardar', mensajeDeError(e)));
  }

  const [hora, minuto] = programacion.hora.split(':').map(Number);

  function moverHora(delta: number) {
    const nueva = `${String((hora + delta + 24) % 24).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
    actualizar({ hora: nueva });
  }

  function moverMinuto(delta: number) {
    const nueva = `${String(hora).padStart(2, '0')}:${String((minuto + delta + 60) % 60).padStart(2, '0')}`;
    actualizar({ hora: nueva });
  }

  function toggleDia(id: number) {
    actualizar({ dias: programacion.dias.includes(id) ? programacion.dias.filter((d) => d !== id) : [...programacion.dias, id] });
  }

  async function conOcupado(accion: () => Promise<void>): Promise<void> {
    if (ocupadoRef.current) return;
    ocupadoRef.current = true;
    setOcupado(true);
    try {
      await accion();
    } catch (e) {
      Alert.alert('No se pudo completar', mensajeDeError(e));
    } finally {
      ocupadoRef.current = false;
      setOcupado(false);
    }
  }

  function confirmar(titulo: string, mensaje: string, etiqueta = 'Restaurar'): Promise<boolean> {
    return new Promise((resolve) => {
      Alert.alert(titulo, mensaje, [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: etiqueta, style: 'destructive', onPress: () => resolve(true) },
      ]);
    });
  }

  async function despuesDeRestaurar() {
    await Promise.all([recargar(), recargarConfig()]);
    Alert.alert('Restaurado', 'Los datos del respaldo ya están en uso.');
  }

  function crearAhora() {
    void conOcupado(async () => {
      const creado = await crearRespaldo();
      await Promise.all([recargar(), recargarConfig()]);
      Alert.alert('Respaldo creado', `${creado.nombre} · ${tamanoLegible(creado.tamano)}`);
    });
  }

  function restaurarInterno(nombre: string) {
    void conOcupado(async () => {
      const ok = await confirmar(
        'Restaurar respaldo',
        'Se reemplazarán TODOS los datos actuales por los de este respaldo. Esta acción no se puede deshacer.',
      );
      if (!ok) return;
      await restaurarRespaldo({ nombre });
      await despuesDeRestaurar();
    });
  }

  function restaurarArchivo() {
    void conOcupado(async () => {
      const elegido = await File.pickFileAsync();
      if (elegido.canceled || !elegido.result) return;
      const archivo = elegido.result;
      const ok = await confirmar(
        'Restaurar desde archivo',
        `Se reemplazarán TODOS los datos actuales por los de ${archivo.name}. Esta acción no se puede deshacer.`,
      );
      if (!ok) return;
      await restaurarRespaldo({ archivo });
      await despuesDeRestaurar();
    });
  }

  function exportar(nombre: string) {
    void conOcupado(async () => {
      try {
        await exportarRespaldo(nombre);
        Alert.alert('Exportado', 'El respaldo se guardó en la carpeta elegida.');
      } catch (e) {
        Alert.alert('No se pudo exportar', mensajeDeError(e));
      }
    });
  }

  function borrar(nombre: string) {
    void conOcupado(async () => {
      const ok = await confirmar('Borrar respaldo', `¿Eliminar ${nombre}?`, 'Borrar');
      if (!ok) return;
      borrarRespaldo(nombre);
      await recargar();
    });
  }

  return (
    <ScrollView style={styles.pantalla} contentContainerStyle={styles.contenido}>
      <Text style={styles.titulo}>Respaldo y restauración</Text>

      <View style={styles.card}>
        <View style={styles.fila}>
          <MaterialCommunityIcons name="clock-outline" size={24} color="#111827" />
          <View style={styles.texto}>
            <Text style={styles.cardTitulo}>Programación automática</Text>
            <Text style={styles.cardDescripcion}>
              {proximo ? `Próximo respaldo: ${proximo}` : 'Se ejecuta al abrir la app, una vez por franja'}
            </Text>
          </View>
          <Switch
            value={programacion.habilitado}
            disabled={ocupado}
            onValueChange={(v) => actualizar({ habilitado: v })}
          />
        </View>

        {programacion.habilitado && (
          <View style={styles.programa}>
            <Text style={styles.label}>Hora</Text>
            <View style={styles.tiempoFila}>
              <Pressable style={styles.paso} onPress={() => moverHora(-1)} disabled={ocupado}>
                <MaterialCommunityIcons name="minus" size={20} color="#111827" />
              </Pressable>
              <Text style={styles.horaTexto}>{String(hora).padStart(2, '0')} h</Text>
              <Pressable style={styles.paso} onPress={() => moverHora(1)} disabled={ocupado}>
                <MaterialCommunityIcons name="plus" size={20} color="#111827" />
              </Pressable>

              <Pressable style={styles.paso} onPress={() => moverMinuto(-15)} disabled={ocupado}>
                <MaterialCommunityIcons name="minus" size={20} color="#111827" />
              </Pressable>
              <Text style={styles.horaTexto}>{String(minuto).padStart(2, '0')} min</Text>
              <Pressable style={styles.paso} onPress={() => moverMinuto(15)} disabled={ocupado}>
                <MaterialCommunityIcons name="plus" size={20} color="#111827" />
              </Pressable>
            </View>

            <Text style={styles.label}>Días</Text>
            <View style={styles.diasFila}>
              {DIAS.map((dia) => {
                const activo = programacion.dias.includes(dia.id);
                return (
                  <Pressable
                    key={dia.id}
                    style={[styles.diaBoton, activo && styles.diaBotonActivo]}
                    onPress={() => toggleDia(dia.id)}
                    disabled={ocupado}
                  >
                    <Text style={[styles.diaTexto, activo && styles.diaTextoActivo]}>{dia.nombre}</Text>
                  </Pressable>
                );
              })}
            </View>
            {programacion.dias.length === 0 && (
              <Text style={styles.aviso}>Sin días seleccionados: nunca se ejecutará.</Text>
            )}
          </View>
        )}
      </View>

      <Pressable
        style={[styles.botonPrimario, ocupado && styles.botonDesactivado]}
        onPress={crearAhora}
        disabled={ocupado}
      >
        <MaterialCommunityIcons name="database-export" size={24} color="#ffffff" />
        <Text style={styles.botonPrimarioTexto}>Crear respaldo ahora</Text>
      </Pressable>

      <Pressable
        style={[styles.botonSecundario, ocupado && styles.botonDesactivado]}
        onPress={restaurarArchivo}
        disabled={ocupado}
      >
        <MaterialCommunityIcons name="database-import" size={24} color="#111827" />
        <Text style={styles.botonSecundarioTexto}>Restaurar desde archivo</Text>
      </Pressable>

      <View style={styles.listaCabecera}>
        <Text style={styles.listaTitulo}>Respaldos guardados</Text>
        <Text style={styles.listaNota}>Se conservan los últimos {RESPALDO_CONSERVAR}</Text>
      </View>

      {respaldos.length === 0 ? (
        <Text style={styles.vacio}>Todavía no hay respaldos.</Text>
      ) : (
        respaldos.map((r) => (
          <View key={r.nombre} style={styles.item}>
            <MaterialCommunityIcons name="database-outline" size={22} color="#2563eb" />
            <View style={styles.texto}>
              <Text style={styles.itemTitulo}>{fechaCorta(r.modificadoEn)}</Text>
              <Text style={styles.itemDescripcion}>
                {tamanoLegible(r.tamano)} · {r.nombre}
              </Text>
            </View>
            <Pressable
              style={styles.itemBoton}
              onPress={() => restaurarInterno(r.nombre)}
              disabled={ocupado}
            >
              <Text style={styles.itemBotonTexto}>Restaurar</Text>
            </Pressable>
            <Pressable style={styles.itemBorrar} onPress={() => exportar(r.nombre)} disabled={ocupado}>
              <MaterialCommunityIcons name="share-outline" size={20} color="#2563eb" />
            </Pressable>
            <Pressable style={styles.itemBorrar} onPress={() => borrar(r.nombre)} disabled={ocupado}>
              <MaterialCommunityIcons name="trash-can-outline" size={20} color="#b91c1c" />
            </Pressable>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1 },
  contenido: { padding: 16, gap: 12, paddingBottom: 32 },
  titulo: { fontSize: 20, fontWeight: '700' },
  card: {
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#f9fafb',
    gap: 12,
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  texto: { flex: 1 },
  cardTitulo: { fontSize: 16, fontWeight: '700' },
  cardDescripcion: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  programa: { gap: 8, marginTop: 8 },
  label: { fontSize: 14, fontWeight: '600' },
  tiempoFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  paso: {
    width: 40,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
  },
  horaTexto: { fontSize: 16, fontWeight: '700', minWidth: 56, textAlign: 'center' },
  diasFila: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  diaBoton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
  },
  diaBotonActivo: { backgroundColor: '#2563eb', borderColor: '#2563eb' },
  diaTexto: { fontSize: 13 },
  diaTextoActivo: { color: '#ffffff', fontWeight: '600' },
  aviso: { fontSize: 12, color: '#b45309' },
  botonPrimario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#2563eb',
  },
  botonPrimarioTexto: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  botonSecundario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#f9fafb',
  },
  botonSecundarioTexto: { color: '#111827', fontSize: 16, fontWeight: '700' },
  listaCabecera: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 8 },
  listaTitulo: { fontSize: 16, fontWeight: '700' },
  listaNota: { fontSize: 12, color: '#6b7280' },
  vacio: { fontSize: 14, color: '#6b7280' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#d1d5db',
    backgroundColor: '#ffffff',
  },
  itemTitulo: { fontSize: 14, fontWeight: '600' },
  itemDescripcion: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  itemBoton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#2563eb',
  },
  itemBotonTexto: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  itemBorrar: { padding: 6 },
  botonDesactivado: { opacity: 0.5 },
});
