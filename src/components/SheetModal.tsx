import { type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  paddingInferiorRequerido,
  paddingSuperiorRequerido,
  type SystemBarInsets,
} from '@/services/insets';

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Porcentaje de la pantalla que ocupa el sheet como maximo. */
  maxHeight?: `${number}%`;
  children: ReactNode;
}

/**
 * Modal hoja inferior compartido por todos los formularios.
 *
 * Con targetSdk 35+ Android es edge-to-edge y el Dialog del `<Modal>` de RN no
 * redimensiona con el teclado, asi que hay que resolver dos cosas a mano:
 *
 * 1. Los insets. `SafeAreaProvider` se monta DENTRO del modal a proposito: cada
 *    ventana de RN es un arbol de React nuevo, asi que el provider de la app no
 *    se ve desde aqui. Montado aqui mide los WindowInsets de la ventana del
 *    Dialog, que es lo que necesitamos: status bar arriba y barra de navegacion
 *    de 3 botones abajo.
 * 2. `statusBarTranslucent` / `navigationBarTranslucent` declaran el mismo edge-
 *    to-edge que ya aplica RN 0.86, y son los flags que leen
 *    react-native-keyboard-controller para no restar de mas los ~48dp de la
 *    barra de 3 botones al medir el teclado.
 */
export function SheetModal({ visible, onClose, maxHeight = '90%', children }: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SheetFrame maxHeight={maxHeight}>{children}</SheetFrame>
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetFrame({ maxHeight, children }: { maxHeight: `${number}%`; children: ReactNode }) {
  const insets = useSafeAreaInsets();

  // Sin literales: la barra inferior cambia de alto segun fabricante, tamano de
  // fuente y tipo de navegacion, asi que el padding sale de los insets en
  // runtime. Ver `src/services/insets.ts` y sus tests para los perfiles.
  const barras: SystemBarInsets = {
    top: insets.top,
    bottom: insets.bottom,
    left: insets.left,
    right: insets.right,
  };

  return (
    <View style={styles.backdrop}>
      {/*
        `behavior="height"` recorta la altura util del sheet cuando aparece el
        teclado. Sin esto el Dialog del `<Modal>` conserva su alto completo
        (medido: 1944px hasta el borde inferior) y el contenido que queda bajo
        el teclado es inalcanzable, porque ademas el ScrollView interno no tiene
        nada que scrollear si su contenido cabe en su viewport.
      */}
      <KeyboardAvoidingView behavior="height" style={styles.avoid}>
        <View
          style={[
            styles.sheet,
            {
              maxHeight,
              paddingTop: paddingSuperiorRequerido(barras),
              paddingBottom: paddingInferiorRequerido(barras),
            },
          ]}
        >
          {children}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  avoid: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
});