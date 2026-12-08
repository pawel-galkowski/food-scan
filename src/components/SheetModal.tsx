import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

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
 * error line and a Cancel / confirm pair. Validating and saving is the caller's job. */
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
      <View style={styles.backdrop}>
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
      </View>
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
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 53, 45, 0.55)', justifyContent: 'center', padding: 22 },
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
