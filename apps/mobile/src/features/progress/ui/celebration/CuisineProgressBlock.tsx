import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { ProgressBar, cuisineOrigin } from '../../../../shared/ui';
import type { CelebrationView } from '../../domain/celebration';
import { CELEBRATION_COPY } from './copy';

export interface CuisineProgressBlockProps {
  readonly cuisine: NonNullable<CelebrationView['cuisine']>;
}

const FLAG_WIDTH = 22;
const FLAG_HEIGHT = 15;
const BAR_THICKNESS = 10;

/** Block B (RN07, UX-02E): surface card with decorative flag, status line and animated progress bar. */
export function CuisineProgressBlock({ cuisine }: CuisineProgressBlockProps) {
  const { cuisineId, name, before, after } = cuisine;
  // ProgressBar starts at the value of its first render, so it mounts on "before" and the
  // switch to "after" is what animates (it already honors reduced motion).
  const [shown, setShown] = useState(before);
  useEffect(() => setShown(after), [after]);

  const Flag = cuisineOrigin(cuisineId).flag;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View
          style={styles.flag}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Flag width={FLAG_WIDTH} height={FLAG_HEIGHT} preserveAspectRatio="none" />
        </View>
        <Text style={styles.line}>
          {after.missing === 0
            ? CELEBRATION_COPY.cuisineComplete(name)
            : CELEBRATION_COPY.cuisineMissing(after.missing, name)}
        </Text>
      </View>
      <ProgressBar
        value={shown.percent / 100}
        thickness={BAR_THICKNESS}
        accessibilityLabel={CELEBRATION_COPY.cuisineA11y(name, after.completed, after.total)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.sm + spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flag: {
    width: FLAG_WIDTH,
    height: FLAG_HEIGHT,
    borderRadius: radius.sm,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  line: { ...typography.caption, ...fontWeight.bold, color: colors.textPrimary, flex: 1 },
});
