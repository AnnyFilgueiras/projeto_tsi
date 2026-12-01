import { StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../../../shared/theme';
import { Skeleton } from '../../../shared/ui';
import { DISCOVER_COPY } from './copy';

/**
 * Loading card with the real card's corners and proportions (§1.5). The decision buttons are not
 * here: the screen shows them disabled in the footer, already where they will be.
 */
export function DiscoverSkeleton() {
  return (
    <View
      accessible
      accessibilityLabel={DISCOVER_COPY.loading}
      accessibilityState={{ busy: true }}
      style={styles.card}
      testID="discover-skeleton"
    >
      {/* The photo slot stretches with the screen, which a fixed-height Skeleton cannot do. */}
      <View style={styles.photo} />
      <View style={styles.body}>
        <Skeleton height={spacing.md} width="34%" />
        <Skeleton height={spacing.lg} width="80%" />
        <Skeleton height={spacing.md} width="56%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  photo: { flex: 1, backgroundColor: colors.surfaceAlt },
  body: { gap: spacing.sm, padding: spacing.md },
});
