import type { RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, spacing, typography } from '../../../../shared/theme';
import { BottomSheet, Button } from '../../../../shared/ui';
import type { HistoryEntry } from '../../domain/progress-model';
import { COLLECTION_COPY } from './copy';
import { StarsRow } from './StarsRow';

export interface HistoryEntrySheetProps {
  readonly entry: HistoryEntry | null;
  /** The card that opened it: the reader focus goes back there on close. */
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onClose: () => void;
  readonly onOpenRecipe: (dishId: string) => void;
}

const SHEET_STAR_SIZE = 20;

/** The full record behind a history row (US12): sections only appear when they have text. */
export function HistoryEntrySheet({
  entry,
  returnFocusTo,
  onClose,
  onOpenRecipe,
}: HistoryEntrySheetProps) {
  return (
    <BottomSheet
      visible={entry !== null}
      onClose={onClose}
      overline={entry ? COLLECTION_COPY.date(entry.date) : undefined}
      title={entry ? (entry.dishName ?? COLLECTION_COPY.unavailableDish) : ''}
      returnFocusTo={returnFocusTo}
      testID="history-sheet"
    >
      {entry ? (
        <>
          <View style={styles.score}>
            <StarsRow stars={entry.stars} size={SHEET_STAR_SIZE} hidden />
            <Text
              style={styles.scoreText}
              accessibilityLabel={COLLECTION_COPY.starsA11y(entry.stars)}
            >
              {COLLECTION_COPY.score(entry.stars)}
            </Text>
          </View>
          {entry.comment ? (
            <View style={styles.section}>
              <Text style={styles.label}>{COLLECTION_COPY.comment}</Text>
              <Text style={styles.body}>{entry.comment}</Text>
            </View>
          ) : null}
          {entry.changes ? (
            <View style={styles.section}>
              <Text style={styles.label}>{COLLECTION_COPY.changes}</Text>
              <Text style={styles.body}>{entry.changes}</Text>
            </View>
          ) : null}
          {/* A dish that left the catalog has no recipe to open (RN01). */}
          {entry.dishName !== null ? (
            <Button
              label={COLLECTION_COPY.seeRecipe}
              onPress={() => {
                onClose();
                onOpenRecipe(entry.dishId);
              }}
            />
          ) : null}
        </>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  score: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  scoreText: {
    ...typography.body,
    ...fontWeight.semibold,
    color: colors.textPrimary,
  },
  section: { gap: spacing.xxs },
  label: { ...typography.overline, color: colors.textSecondary, textTransform: 'uppercase' },
  body: { ...typography.body, color: colors.textPrimary },
});
