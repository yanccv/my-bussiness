import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

interface Props {
  visible: boolean;
  valor: string;
  onClose: () => void;
}

export function QrEsperaModal({ visible, valor, onClose }: Props) {
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.fondo}>
        <View style={styles.tarjeta}>
          <Text style={styles.titulo}>Mostrale este código al invitado</Text>
          <Text style={styles.ayuda}>Debe escanearlo con la cámara para conectarse.</Text>
          <View style={styles.qr}>
            <QRCode value={valor} size={220} />
          </View>
          <Text style={styles.estado}>Esperando conexión… (hasta 60 s)</Text>
          <Pressable style={styles.boton} onPress={onClose}>
            <Text style={styles.botonTexto}>Cerrar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  tarjeta: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  titulo: { fontSize: 17, fontWeight: '700', color: '#111827', textAlign: 'center' },
  ayuda: { fontSize: 13, color: '#6b7280', textAlign: 'center' },
  qr: { padding: 12, backgroundColor: '#ffffff' },
  estado: { fontSize: 13, color: '#4338ca', fontWeight: '600' },
  boton: {
    marginTop: 4,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 28,
    borderWidth: 1,
    borderColor: '#d1d5db',
  },
  botonTexto: { fontSize: 15, fontWeight: '600', color: '#374151' },
});
