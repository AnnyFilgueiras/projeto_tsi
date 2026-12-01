import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../../../../shared/theme';
import { Skeleton } from '../../../../shared/ui';
import { KITCHEN_COPY } from './copy';

const THUMB_SIZE = 72;
const LINE_HEIGHT = 12;
const LINES = ['80%', '50%', '65%'] as const;

/** Three cards shaped like the real ones (72 dp thumbnail, three lines), §1.5 and 05-cozinha. */
export function KitchenSkeleton() {
  return (
    <View
      accessible
      accessibilityLabel={KITCHEN_COPY.loading}
      accessibilityState={{ busy: true }}
      // Read once when it appears; the lists replace it without another announcement.
      accessibilityLiveRegion="polite"
      style={styles.container}
      testID="kitchen-skeleton"
    >
      {[0, 1, 2].map((key) => (
        <View key={key} style={styles.card}>
          <Skeleton height={THUMB_SIZE} width={THUMB_SIZE} />
          <View style={styles.lines}>
            {LINES.map((width) => (
              <Skeleton key={width} height={LINE_HEIGHT} width={width} radius="pill" />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const CARD_GAP = spacing.sm + spacing.xs;

const styles = StyleSheet.create({
  container: { gap: spacing.sm + spacing.xxs },
  card: {
    flexDirection: 'row',
    gap: CARD_GAP,
    padding: CARD_GAP,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  lines: { flex: 1, gap: spacing.sm, paddingTop: spacing.xs },
});
