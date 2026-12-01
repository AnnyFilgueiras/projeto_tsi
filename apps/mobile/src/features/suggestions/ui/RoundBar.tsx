import { StyleSheet, View } from 'react-native';
import { borderWidth, colors, radius, spacing } from '../../../shared/theme';

const SEGMENT_HEIGHT = 8;

export interface RoundBarProps {
  readonly total: number;
  /** How many cards were already decided; the next segment is the current card. */
  readonly decided: number;
}

/**
 * One segment per card of the round (04-descobrir.html): green for decided, lime for the current
 * one. Hidden from screen readers: "Sugestão 2 de 5" next to it already says the same.
 */
export function RoundBar({ total, decided }: RoundBarProps) {
  return (
    <View
      style={styles.bar}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="round-bar"
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[
            styles.segment,
            index < decided ? styles.done : index === decided ? styles.current : null,
          ]}
          testID={`round-segment-${index < decided ? 'done' : index === decided ? 'current' : 'next'}`}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: spacing.xs },
  segment: {
    flex: 1,
    height: SEGMENT_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  done: { backgroundColor: colors.progress },
  // Lime alone is 1.54:1 on the track; the green outline brings it to 6.36:1 (1.4.11).
  current: {
    backgroundColor: colors.accent,
    borderWidth: borderWidth.regular,
    borderColor: colors.primary,
  },
});
