import type { RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../../shared/theme';
import { BottomSheet } from '../../../../shared/ui';
import type { EarnedBadge } from '../../domain/progress-model';
import { COLLECTION_COPY } from './copy';
import { MedalArt } from './MedalArt';

export interface MedalSheetProps {
  readonly badge: EarnedBadge | null;
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onClose: () => void;
}

const BIG_MEDAL = 80;

/** Details of an earned badge: when it came and what earned it (RN04: criteria stay visible). */
export function MedalSheet({ badge, returnFocusTo, onClose }: MedalSheetProps) {
  return (
    <BottomSheet
      visible={badge !== null}
      onClose={onClose}
      overline={
        badge
          ? COLLECTION_COPY.earnedOn(
              badge.unlockedAt ? COLLECTION_COPY.date(badge.unlockedAt) : null,
            )
          : undefined
      }
      title={badge?.name ?? ''}
      returnFocusTo={returnFocusTo}
      testID="medal-sheet"
    >
      {badge ? (
        <View style={styles.body}>
          <MedalArt iconKey={badge.iconKey} size={BIG_MEDAL} />
          <Text style={styles.description}>{badge.description}</Text>
        </View>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { alignItems: 'center', gap: spacing.md },
  description: { ...typography.body, color: colors.textPrimary, textAlign: 'center' },
});
