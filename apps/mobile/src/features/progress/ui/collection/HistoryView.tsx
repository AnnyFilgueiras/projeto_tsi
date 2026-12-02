import { type RefObject, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  elevation,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../../shared/theme';
import { DishThumb, Icon, SearchField } from '../../../../shared/ui';
import { filterHistory } from '../../domain/history-search';
import type { HistoryEntry } from '../../domain/progress-model';
import { COLLECTION_COPY } from './copy';
import { StarsRow } from './StarsRow';

export interface HistoryViewProps {
  readonly history: readonly HistoryEntry[];
  /** Opens the record sheet; the focus returns to `returnFocusTo` when it closes. */
  readonly onOpenEntry: (entry: HistoryEntry, returnFocusTo: RefObject<View | null>) => void;
}

const CARD_STAR_SIZE = 14;

/**
 * US12 / RN06: every preparation as a card, newest first, with a search by dish name on top so
 * an old preparation is easy to find; a repeated dish shows one card per record.
 */
export function HistoryView({ history, onOpenEntry }: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const shown = filterHistory(history, query);

  return (
    <View style={styles.view}>
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={COLLECTION_COPY.searchPlaceholder}
        accessibilityLabel={COLLECTION_COPY.searchA11y}
      />
      {shown.map((entry) => (
        <HistoryCard key={entry.ratingId} entry={entry} onOpen={onOpenEntry} />
      ))}
      {/* Mounted empty so the polite live region announces the text when it appears. */}
      <View accessibilityLiveRegion="polite" testID="history-results-status">
        {shown.length === 0 ? (
          <Text style={styles.noResults}>{COLLECTION_COPY.noResults}</Text>
        ) : null}
      </View>
    </View>
  );
}

function HistoryCard({
  entry,
  onOpen,
}: {
  entry: HistoryEntry;
  onOpen: HistoryViewProps['onOpenEntry'];
}) {
  const ref = useRef<View>(null);
  const name = entry.dishName ?? COLLECTION_COPY.unavailableDish;
  const date = COLLECTION_COPY.date(entry.date);
  return (
    <Pressable
      ref={ref}
      onPress={() => onOpen(entry, ref)}
      accessibilityRole="button"
      accessibilityLabel={COLLECTION_COPY.historyA11y(name, entry.stars, date, entry.hasChanges)}
      style={styles.card}
      testID={`history-${entry.ratingId}`}
    >
      <DishThumb image={entry.photoUri ? { uri: entry.photoUri } : undefined} />
      <View style={styles.text}>
        <Text style={styles.name}>{name}</Text>
        <View style={styles.meta}>
          <View style={styles.score}>
            <StarsRow stars={entry.stars} size={CARD_STAR_SIZE} hidden />
            <Text style={styles.scoreText}>{COLLECTION_COPY.score(entry.stars)}</Text>
          </View>
          <Text style={styles.date}>{date}</Text>
          {entry.hasChanges ? (
            <View style={styles.touch}>
              <Icon name="pencil" size={14} color={colors.successUnlock} />
              <Text style={styles.touchText}>{COLLECTION_COPY.personalTouch}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  view: { gap: spacing.sm },
  card: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.card,
  },
  text: { flex: 1, gap: spacing.xxs },
  name: { ...typography.body, ...fontWeight.bold, color: colors.textPrimary },
  // Wraps at 200% font: the card grows instead of cutting the date or the note.
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  score: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  scoreText: { ...typography.caption, ...fontWeight.bold, color: colors.textPrimary },
  date: { ...typography.caption, color: colors.textSecondary },
  touch: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  touchText: { ...typography.caption, ...fontWeight.semibold, color: colors.successUnlock },
  noResults: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
