import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SheetModal } from '@/components/SheetModal';

export interface FieldConfig {
  key: string;
  label: string;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'email-address' | 'phone-pad';
  required?: boolean;
}

interface Props {
  visible: boolean;
  title: string;
  fields: FieldConfig[];
  values: Record<string, string>;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  onChange: (key: string, value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  children?: ReactNode;
}

export function FormModal({ visible, title, fields, values, submitLabel, busy, error, onChange, onSubmit, onClose, children }: Props) {
  return (
    <SheetModal visible={visible} onClose={onClose} maxHeight="90%">
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Pressable onPress={onClose} hitSlop={12}>
                <Text style={styles.close}>Cerrar</Text>
              </Pressable>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              {fields.map((field) => (
                <View key={field.key} style={styles.field}>
                  <Text style={styles.label}>
                    {field.label}
                    {field.required ? ' *' : ''}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={values[field.key] ?? ''}
                    onChangeText={(v) => onChange(field.key, v)}
                    placeholder={field.placeholder}
                    placeholderTextColor="#9ca3af"
                    keyboardType={field.keyboardType ?? 'default'}
                    autoCapitalize={field.key === 'email' ? 'none' : 'words'}
                  />
                </View>
              ))}

              {children}

              {error ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>

            {/*
              Sin KeyboardStickyView: el sheet ya se encoge con el teclado via
              KeyboardAvoidingView (ver SheetModal), asi que los botones ocupan su
              sitio en el flujo al final del sheet. Con el sticky encima, el footer
              se posicionaba sobre el ScrollView y tapaba los campos.
            */}
            <View style={styles.footer}>
              <Pressable style={[styles.button, styles.buttonGhost]} onPress={onClose}>
                <Text style={styles.buttonGhostText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.button, styles.buttonPrimary, busy ? styles.buttonDisabled : null]}
                onPress={onSubmit}
                disabled={busy}
              >
                <Text style={styles.buttonPrimaryText}>{busy ? 'Guardando…' : submitLabel}</Text>
              </Pressable>
            </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontSize: 18, fontWeight: '700', color: '#111827' },
  close: { fontSize: 14, color: '#2563eb', fontWeight: '600' },
  bodyScroll: { flexGrow: 1 },
  body: { padding: 16, gap: 12 },
  bodyGrow: { flexGrow: 1 },
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: '#374151' },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#111827',
    backgroundColor: '#f9fafb',
  },
  error: { color: '#b91c1c', fontSize: 13, marginTop: 4 },
  footer: { flexDirection: 'row', gap: 12, padding: 16, borderTopWidth: StyleSheet.hairlineWidth },
  button: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  buttonPrimary: { backgroundColor: '#111827' },
  buttonPrimaryText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  buttonGhost: { backgroundColor: '#f3f4f6' },
  buttonGhostText: { color: '#111827', fontWeight: '600', fontSize: 15 },
  buttonDisabled: { opacity: 0.6 },
});