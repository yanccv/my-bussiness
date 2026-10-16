import { useRef } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

interface Props {
  visible: boolean;
  onClose: () => void;
  onLeido: (texto: string) => void;
}

export function EscanearQrModal({ visible, onClose, onLeido }: Props) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const yaLeido = useRef(false);

  function manejarLectura(data: string) {
    if (yaLeido.current) return;
    yaLeido.current = true;
    onLeido(data);
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => {
        yaLeido.current = false;
      }}
    >
      <View style={styles.container}>
        {permiso?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => manejarLectura(data)}
          />
        ) : (
          <View style={styles.sinPermiso}>
            <Text style={styles.mensaje}>
              Necesitamos la cámara para escanear el código del anfitrión.
            </Text>
            {permiso && !permiso.canAskAgain ? (
              <Text style={styles.mensaje}>
                El permiso está bloqueado. Activalo en Ajustes del sistema.
              </Text>
            ) : (
              <Pressable style={styles.botonPermiso} onPress={() => void pedirPermiso()}>
                <Text style={styles.botonPermisoTexto}>Permitir cámara</Text>
              </Pressable>
            )}
          </View>
        )}

        <View style={styles.marco} pointerEvents="none">
          <View style={styles.marcoRecuadro} />
          <Text style={styles.instruccion}>Apuntá al código QR del anfitrión</Text>
        </View>

        <Pressable style={styles.cancelar} onPress={onClose}>
          <Text style={styles.cancelarTexto}>Cancelar</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  sinPermiso: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  mensaje: { color: '#f9fafb', fontSize: 15, textAlign: 'center' },
  botonPermiso: {
    backgroundColor: '#6366f1',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  botonPermisoTexto: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  marco: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16 },
  marcoRecuadro: {
    width: 240,
    height: 240,
    borderWidth: 3,
    borderColor: '#ffffff',
    borderRadius: 16,
  },
  instruccion: { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  cancelar: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: 'rgba(17,24,39,0.7)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  cancelarTexto: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
