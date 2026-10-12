import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable } from 'react-native';

interface Props {
  onPress: () => void;
  color?: string;
}

/** Acción "agregar" del header: un solo icono, igual en todas las pestañas. */
export function BotonAgregar({ onPress, color = '#2563eb' }: Props) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel="Agregar"
    >
      <MaterialCommunityIcons name="plus" size={26} color={color} />
    </Pressable>
  );
}
