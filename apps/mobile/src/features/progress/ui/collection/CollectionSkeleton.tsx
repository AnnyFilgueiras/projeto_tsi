import { StyleSheet, View } from 'react-native';
import { colors, elevation, radius, spacing } from '../../../../shared/theme';
import { Skeleton } from '../../../../shared/ui';
import { COLLECTION_COPY } from './copy';

const ROWS = [0, 1, 2, 3, 4];

/** Loading state: five rows shaped like the cuisine list (§1.5), read once as busy. */
export function CollectionSkeleton() {
  return (
    <View
      accessible
      accessibilityLabel={COLLECTION_COPY.loading}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      style={styles.container}
      testID="collection-skeleton"
    >
      {ROWS.map((key) => (
        <View key={key} style={styles.card}>
          <Skeleton height={spacing.lg} width="60%" />
          <Skeleton height={spacing.sm} radius="pill" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.card,
  },
});
