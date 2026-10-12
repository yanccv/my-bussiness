import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { BotonAgregar } from '@/components/BotonAgregar';
import { FormModal, type FieldConfig } from '@/components/FormModal';
import { useAsyncList, useDatabase } from '@/hooks/data';
import { eliminarImagenProducto, guardarImagenProducto } from '@/lib/productoImagen';
import { createProducto, listProductos, softDeleteProducto, updateProducto } from '@/repositories/productos';
import type { Producto } from '@/db/schema';

const FIELDS: FieldConfig[] = [
  { key: 'nombre', label: 'Nombre', required: true, placeholder: 'Arroz 5lb' },
  { key: 'nombre_corto', label: 'Nombre corto', placeholder: 'Opcional · se muestra en Ventas' },
  { key: 'codigo', label: 'Código', placeholder: 'Opcional' },
  { key: 'precio', label: 'Precio', required: true, keyboardType: 'numeric', placeholder: '0.00' },
  { key: 'stock', label: 'Stock', required: true, keyboardType: 'numeric', placeholder: '0' },
];

const EMPTY: Record<string, string> = { nombre: '', nombre_corto: '', codigo: '', precio: '', stock: '' };

export default function ProductosScreen() {
  const { state } = useDatabase();
  const loader = useCallback(() => listProductos(), []);
  const { data, loading, error, reload } = useAsyncList<Producto>(loader);

  // El tab navigator mantiene esta pantalla montada: refresca el stock cuando cambia
  // por reposiciones o ventas hechas desde otras pestanas.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Producto | null>(null);
  const [values, setValues] = useState<Record<string, string>>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [imagenUri, setImagenUri] = useState<string | null>(null);
  const [imagenBusy, setImagenBusy] = useState(false);
  const [fabricado, setFabricado] = useState(false);

  const subtotal = useMemo(() => data.reduce((acc, p) => acc + p.precio * p.stock, 0), [data]);

  function openCreate() {
    setEditing(null);
    setValues(EMPTY);
    setImagenUri(null);
    setFabricado(false);
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(producto: Producto) {
    setEditing(producto);
    setValues({
      nombre: producto.nombre,
      nombre_corto: producto.nombre_corto ?? '',
      codigo: producto.codigo ?? '',
      precio: String(producto.precio),
      stock: String(producto.stock),
    });
    setImagenUri(producto.imagen_uri ?? null);
    setFabricado(producto.fabricado ?? false);
    setFormError(null);
    setModalOpen(true);
  }

  function onChange(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function lanzarPicker(
    abrir: (opts: ImagePicker.ImagePickerOptions) => Promise<ImagePicker.ImagePickerResult>,
  ) {
    setImagenBusy(true);
    setFormError(null);
    try {
      const resultado = await abrir({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (!resultado.canceled && resultado.assets[0]) {
        // Reemplazar la imagen previa (si la hay) para no acumular archivos huerfanos.
        eliminarImagenProducto(imagenUri);
        const uri = await guardarImagenProducto(resultado.assets[0].uri);
        setImagenUri(uri);
      }
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setImagenBusy(false);
    }
  }

  async function elegirGaleria() {
    await lanzarPicker((opts) => ImagePicker.launchImageLibraryAsync(opts));
  }

  async function tomarFoto() {
    const permiso = await ImagePicker.requestCameraPermissionsAsync();
    if (!permiso.granted) {
      setFormError('Permiso de cámara denegado');
      return;
    }
    await lanzarPicker((opts) => ImagePicker.launchCameraAsync(opts));
  }

  function quitarImagen() {
    eliminarImagenProducto(imagenUri);
    setImagenUri(null);
  }

  async function onSubmit() {
    const nombre = (values.nombre ?? '').trim();
    const precio = Number((values.precio ?? '').replace(',', '.'));
    const stock = Number((values.stock ?? '').replace(',', '.'));

    if (!nombre) {
      setFormError('El nombre es obligatorio');
      return;
    }
    if (!Number.isFinite(precio) || precio < 0) {
      setFormError('Precio inválido');
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      setFormError('Stock inválido');
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      const payload = {
        nombre,
        nombre_corto: values.nombre_corto ?? null,
        codigo: values.codigo ?? null,
        precio,
        stock,
        imagen_uri: imagenUri,
        fabricado,
      };
      if (editing) {
        await updateProducto(editing.id, payload);
      } else {
        await createProducto(payload);
      }
      setModalOpen(false);
      await reload();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete(producto: Producto) {
    Alert.alert('Eliminar producto', `¿Eliminar «${producto.nombre}»?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          await softDeleteProducto(producto.id);
          await reload();
        },
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Productos', headerRight: () => <BotonAgregar onPress={openCreate} /> }} />

      {state === 'loading' ? <Text style={styles.message}>Preparando base de datos…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {state === 'ready' && !loading && data.length === 0 ? (
        <Text style={styles.message}>Aún no hay productos. Toca el + para crear el primero.</Text>
      ) : null}

      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => openEdit(item)} onLongPress={() => confirmDelete(item)}>
            {item.imagen_uri ? (
              <Image source={{ uri: item.imagen_uri }} style={styles.filaMiniatura} resizeMode="cover" />
            ) : (
              <View style={styles.filaMiniaturaVacia}>
                <Text style={styles.filaMiniaturaIcono}>{item.icono ?? '•'}</Text>
              </View>
            )}
            <View style={styles.rowMain}>
              <Text style={styles.name}>{item.nombre}</Text>
              <Text style={styles.meta}>
                {item.codigo ? `${item.codigo} · ` : ''}stock {item.stock}
              </Text>
            </View>
            <Text style={styles.price}>{item.precio.toFixed(2)}</Text>
          </Pressable>
        )}
        ListFooterComponent={
          data.length > 0 ? (
            <View style={styles.footer}>
              <Text style={styles.footerText}>{data.length} productos · valor {subtotal.toFixed(2)}</Text>
              <Text style={styles.hint}>Mantén pulsado para eliminar · toca para editar</Text>
            </View>
          ) : null
        }
      />

      <FormModal
        visible={modalOpen}
        title={editing ? 'Editar producto' : 'Nuevo producto'}
        fields={FIELDS}
        values={values}
        submitLabel={editing ? 'Guardar cambios' : 'Agregar'}
        busy={busy}
        error={formError}
        onChange={onChange}
        onSubmit={onSubmit}
        onClose={() => setModalOpen(false)}
      >
        <View style={styles.fabricadoFila}>
          <View style={styles.fabricadoTexto}>
            <Text style={styles.label}>Fabricado</Text>
            <Text style={styles.fabricadoAyuda}>
              Se produce en casa y no se compra; se repone desde Ajustes.
            </Text>
          </View>
          <Switch value={fabricado} onValueChange={setFabricado} />
        </View>
        <View style={styles.imagenSeccion}>
          <Text style={styles.label}>Imagen de referencia</Text>
          {imagenUri ? (
            <Image source={{ uri: imagenUri }} style={styles.imagenPrevia} resizeMode="contain" />
          ) : (
            <View style={styles.imagenPlaceholder}>
              <Text style={styles.imagenPlaceholderTexto}>Sin imagen</Text>
            </View>
          )}
          <View style={styles.imagenBotones}>
            <Pressable style={[styles.imagenBoton, imagenBusy ? styles.imagenBotonDisabled : null]} onPress={elegirGaleria} disabled={imagenBusy}>
              <Text style={styles.imagenBotonTexto}>{imagenBusy ? 'Guardando…' : 'Galería'}</Text>
            </Pressable>
            <Pressable style={[styles.imagenBoton, imagenBusy ? styles.imagenBotonDisabled : null]} onPress={tomarFoto} disabled={imagenBusy}>
              <Text style={styles.imagenBotonTexto}>Cámara</Text>
            </Pressable>
            {imagenUri ? (
              <Pressable style={styles.imagenBotonQuitar} onPress={quitarImagen} disabled={imagenBusy}>
                <Text style={styles.imagenQuitarTexto}>Quitar</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={styles.imagenAyuda}>
            Se muestra en la fila de ventas del cliente. Escoge una foto cuadrada para que se vea mejor.
          </Text>
        </View>
      </FormModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  filaMiniatura: { width: 40, height: 40, borderRadius: 8 },
  filaMiniaturaVacia: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
  },
  filaMiniaturaIcono: { fontSize: 16, color: '#9ca3af' },
  rowMain: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600', color: '#111827' },
  meta: { fontSize: 13, color: '#6b7280', marginTop: 2 },
  price: { fontSize: 16, fontWeight: '700', color: '#111827' },
  message: { padding: 24, textAlign: 'center', color: '#6b7280', fontSize: 14 },
  error: { padding: 16, color: '#b91c1c' },
  footer: { padding: 16, gap: 4 },
  footerText: { fontSize: 13, fontWeight: '600', color: '#374151' },
  hint: { fontSize: 12, color: '#9ca3af' },
  imagenSeccion: { gap: 6, marginTop: 4 },
  fabricadoFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 10,
    padding: 12,
  },
  fabricadoTexto: { flex: 1, gap: 2 },
  fabricadoAyuda: { fontSize: 12, color: '#6b7280' },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  imagenPrevia: { width: 96, height: 96, borderRadius: 8, backgroundColor: '#f3f4f6', alignSelf: 'flex-start' },
  imagenPlaceholder: {
    width: 96,
    height: 96,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
    alignSelf: 'flex-start',
  },
  imagenPlaceholderTexto: { fontSize: 12, color: '#9ca3af' },
  imagenBotones: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  imagenBoton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#111827',
  },
  imagenBotonDisabled: { opacity: 0.6 },
  imagenBotonTexto: { color: '#ffffff', fontWeight: '600', fontSize: 13 },
  imagenBotonQuitar: { paddingVertical: 9, paddingHorizontal: 4 },
  imagenQuitarTexto: { color: '#b91c1c', fontWeight: '600', fontSize: 13 },
  imagenAyuda: { fontSize: 12, color: '#9ca3af' },
});