import { StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, radius, spacing, typography } from '../../../../shared/theme';
import { COLLECTION_COPY } from './copy';

export type ChainDot = 'done' | 'ready' | 'todo';

const DOT_SIZE = 8;

/**
 * Compact form of a trail: one dot per level (green = done, lime = ready to cook, beige =
 * pending or mystery) and "1 de 2". Decorative: the trail's button label already reads it.
 */
export function ChainDots({ dots }: { readonly dots: readonly ChainDot[] }) {
  const done = dots.filter((dot) => dot === 'done').length;
  return (
    <View
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.dots}>
        {dots.map((dot, index) => (
          <View key={index} style={[styles.dot, LOOK[dot]]} />
        ))}
      </View>
      <Text style={styles.count}>{COLLECTION_COPY.progressOf(done, dots.length)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dots: { flexDirection: 'row', gap: spacing.xxs + 1 },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: radius.pill },
  count: { ...typography.overline, ...fontWeight.bold, color: colors.textSecondary },
});

const LOOK = StyleSheet.create({
  done: { backgroundColor: colors.primary },
  ready: { backgroundColor: colors.accent },
  todo: { backgroundColor: colors.surfaceAlt },
});
