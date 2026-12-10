import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

type SheetModalProps = {
  eyebrow: string;
  title: string;
  description?: string;
  /** A validation message; the sheet stays open so the field can be fixed. */
  error?: string | null;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
};

/** The card both editors share: dimmed backdrop, heading, fields, an optional
 * error line and a Cancel / confirm pair. Validating and saving is the caller's job.
 *
 * The app draws edge-to-edge, so the window does not resize for the keyboard.
 * KeyboardAvoidingView lifts the card and ScrollView keeps the fields and buttons
 * reachable; `keyboardShouldPersistTaps` lets a tap reach a button while the
 * keyboard is up, so the user never has to press Back, which would cancel the
 * sheet. */
export function SheetModal({
  eyebrow,
  title,
  description,
  error,
  confirmLabel,
  onCancel,
  onConfirm,
  children,
}: SheetModalProps) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scrollBody}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={styles.title}>{title}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}

          {children}

          {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.actions}>
              <Pressable style={styles.cancelButton} onPress={onCancel}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.confirmButton} onPress={onConfirm}>
                <Text style={styles.confirmText}>{confirmLabel}</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Field chrome shared by the editor sheets, so both look the same. */
export const fieldStyles = StyleSheet.create({
  label: { color: colors.faint, fontSize: 10, letterSpacing: 1.1, fontWeight: '800', marginTop: 18, marginBottom: 6 },
  hint: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  textInput: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 16,
    fontWeight: '700',
  },
  numberRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14 },
  numberInput: { flex: 1, color: colors.ink, fontSize: 26, fontWeight: '800', paddingVertical: 12 },
  unit: { color: colors.faint, fontSize: 12, fontWeight: '700' },
});

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 53, 45, 0.55)' },
  scrollBody: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: { backgroundColor: colors.cream, borderRadius: 20, padding: 22 },
  eyebrow: { color: colors.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: '800', marginBottom: 6 },
  title: { color: colors.ink, fontSize: 21, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
  error: { color: colors.amberDeep, fontSize: 12, fontWeight: '700', marginTop: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelButton: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 11, backgroundColor: '#F1F3EE' },
  cancelText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  confirmButton: { flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: 11, backgroundColor: colors.ink },
  confirmText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
});
