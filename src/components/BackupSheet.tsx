import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  BackupUnreadableError,
  backupFileName,
  buildBackup,
  mergeMeals,
  parseBackup,
  type BackupContents,
  type BackupGoal,
} from '../backup';
import { goalAfterRestore } from '../goals';
import { colors } from '../theme';
import type { Meal } from '../types';
import { SheetModal } from './SheetModal';

type BackupSheetProps = {
  meals: Meal[];
  /** The goal this phone holds; it goes into the file so a new phone keeps it. */
  goal: BackupGoal;
  /** The log and goal after a restore. The sheet merges first, so the count it
   * shows is the count the screen will hold. */
  onRestore: (contents: BackupContents) => void;
  onClose: () => void;
};

const plural = (value: number, word: string) => `${value} ${word}${value === 1 ? '' : 's'}`;

/** Reads the file the picker returned.
 *
 * The picker copies its choice into Expo Go's cache, and the new File class
 * answers "Missing READ permission" for that copy, so fetch reads it instead.
 * The same call reads a content:// file from another provider. A file:// read
 * carries no status code, so only a content:// answer is checked. */
async function readPickedFile(uri: string): Promise<string> {
  const response = await fetch(uri);
  if (!uri.startsWith('file:') && !response.ok) {
    throw new Error(`The file could not be opened (${response.status}).`);
  }
  return response.text();
}

/** Writes the log to a JSON file and hands it to the share sheet, or reads such
 * a file back. The log lives on one phone only, so this is the way to keep it
 * when the app data is cleared or the phone is replaced. */
export function BackupSheet({ meals, goal, onRestore, onClose }: BackupSheetProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Runs one action with the busy flag and the two message lines handled here,
   * so both actions cannot drift apart. The action returns the line to show, or
   * null when there is nothing to say (a cancelled picker). */
  const run = async (action: () => Promise<string | null>, failure: string) => {
    if (isBusy) return;

    setIsBusy(true);
    setMessage(null);
    setError(null);
    try {
      setMessage(await action());
    } catch (actionError) {
      if (actionError instanceof BackupUnreadableError) {
        setError(actionError.message);
      } else {
        console.warn(failure, actionError);
        setError(failure);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const exportLog = async () => {
    if (isBusy) return;
    if (meals.length === 0) {
      setMessage(null);
      setError('There are no meals to back up yet. Log a meal first.');
      return;
    }
    if (!(await Sharing.isAvailableAsync())) {
      setMessage(null);
      setError('This device cannot share files, so the backup cannot be saved from here.');
      return;
    }

    await run(async () => {
      const now = new Date();
      const file = new File(Paths.cache, backupFileName(now));
      file.create({ overwrite: true });
      file.write(buildBackup(meals, goal, now));

      // The share sheet is where the file leaves the app: to Drive, a mail draft,
      // or the phone's own file storage.
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/json',
        dialogTitle: 'Save your meal log',
        UTI: 'public.json',
      });
      return `A backup of ${plural(meals.length, 'meal')} is ready to save or send.`;
    }, 'The backup file could not be made. Try again.');
  };

  const restoreLog = () =>
    run(async () => {
      // Any type is offered: some providers report a .json file as plain text,
      // and a filtered picker would hide the backup the user made.
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (picked.canceled) return null;

      const contents = parseBackup(await readPickedFile(picked.assets[0].uri));
      if (contents.meals.length === 0) {
        throw new BackupUnreadableError('That file has no meals in it. Nothing was changed.');
      }

      const { meals: merged, added, skipped } = mergeMeals(meals, contents.meals);
      if (added === 0) {
        return `All ${plural(contents.meals.length, 'meal')} in that file are already in your log. Nothing changed.`;
      }

      // A goal the user set on this phone is newer than the backup, so it wins;
      // the file's goal only lands on a phone that still has the default.
      const nextGoal = goalAfterRestore(goal, contents.goal);
      onRestore({ meals: merged, goal: nextGoal });
      const goalNote = nextGoal
        ? ' The goal from the file is now in use.'
        : contents.goal
          ? ' Your goal on this phone was kept.'
          : '';
      return `Added ${plural(added, 'meal')} from the file.${skipped > 0 ? ` ${skipped} were already in your log.` : ''}${goalNote}`;
    }, 'The file could not be opened. Try another file.');

  return (
    <SheetModal
      eyebrow="LOG BACKUP"
      title="Back up or restore your log"
      description="Your log and goal are kept on this phone only. A backup file moves them to a new phone and brings them back after the app data is cleared."
      error={error}
      confirmLabel="Share backup"
      onCancel={onClose}
      onConfirm={exportLog}
    >
      <View style={styles.body}>
        <Text style={styles.summary}>
          {meals.length === 0 ? 'Nothing logged yet.' : `The log holds ${plural(meals.length, 'meal')}.`}
        </Text>

        <Pressable
          style={[styles.secondaryButton, isBusy && styles.buttonBusy]}
          onPress={restoreLog}
          disabled={isBusy}
          accessibilityRole="button"
          accessibilityLabel="Restore the log from a file"
        >
          <Text style={styles.secondaryText}>Restore from a file</Text>
        </Pressable>

        {isBusy ? <Text style={styles.status}>Working…</Text> : null}
        {message ? <Text style={styles.status}>{message}</Text> : null}
        <Text style={styles.note}>
          A restore adds the meals you do not have yet. It never removes or changes the entries already in your log. A goal
          you set on this phone is kept. The file's goal is used only while this phone still has the default goal.
        </Text>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  body: { marginTop: 16 },
  summary: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 12 },
  secondaryButton: {
    backgroundColor: '#F1F3EE',
    borderRadius: 11,
    alignItems: 'center',
    paddingVertical: 13,
  },
  buttonBusy: { opacity: 0.5 },
  secondaryText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  status: { color: colors.green, fontSize: 12, fontWeight: '700', lineHeight: 17, marginTop: 12 },
  note: { color: colors.muted, fontSize: 11, lineHeight: 16, marginTop: 12 },
});
