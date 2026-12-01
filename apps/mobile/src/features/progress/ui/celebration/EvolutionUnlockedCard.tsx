import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { Button, DishThumb, Icon, useReducedMotionSetting } from '../../../../shared/ui';
import { CELEBRATION_COPY } from './copy';

export interface EvolutionUnlockedCardProps {
  readonly dishId: string;
  readonly name: string;
  readonly level: number;
  readonly onOpen: (dishId: string) => void;
}

const TILE_SIZE = 52;
const REVEAL_DELAY_MS = 450;
const HALF_FLIP_MS = 200;

/**
 * Block C (RN02, UX-02E): reveals the newly unlocked evolution with a safe horizontal flip
 * (`scaleX: 1 → 0 → 1`, avoiding Android Fabric `rotateY` glitches). Catalog index carries no
 * dish photos yet, so both tiles use the official DishThumb vector placeholder (ADR-012).
 */
export function EvolutionUnlockedCard({ dishId, name, level, onOpen }: EvolutionUnlockedCardProps) {
  const reduced = useReducedMotionSetting();
  const animate = reduced === false;
  const [revealed, setRevealed] = useState(!animate);
  const scaleX = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animate) {
      setRevealed(true);
      scaleX.setValue(1);
      return;
    }
    setRevealed(false);
    scaleX.setValue(1);
    const timer = setTimeout(() => {
      Animated.timing(scaleX, {
        toValue: 0,
        duration: HALF_FLIP_MS,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setRevealed(true);
        Animated.timing(scaleX, {
          toValue: 1,
          duration: HALF_FLIP_MS,
          useNativeDriver: true,
        }).start();
      });
    }, REVEAL_DELAY_MS);
    return () => {
      clearTimeout(timer);
      scaleX.stopAnimation();
    };
  }, [animate, scaleX]);

  return (
    <View style={styles.card}>
      <Text style={styles.overline}>{CELEBRATION_COPY.evolutionLabel}</Text>

      {/* Expose the real evolution name from mount so TalkBack never contradicts the opening summary. */}
      <View
        style={styles.row}
        accessible
        accessibilityLabel={`${CELEBRATION_COPY.evolutionLevel(level)}, ${name}`}
      >
        <View
          style={styles.tile}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <DishThumb variant="fill" />
        </View>
        <View
          style={styles.arrow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Icon name="unlock" size={18} color={colors.primary} />
        </View>
        <Animated.View
          style={[styles.tile, !revealed && styles.mysteryTile, { transform: [{ scaleX }] }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {revealed ? <DishThumb variant="fill" /> : <Text style={styles.mysteryMark}>?</Text>}
        </Animated.View>

        <View style={styles.info}>
          <Text style={styles.level}>{CELEBRATION_COPY.evolutionLevel(level)}</Text>
          <Text style={styles.name}>{revealed ? name : CELEBRATION_COPY.mysteryDish}</Text>
        </View>
      </View>

      <Button
        label={CELEBRATION_COPY.meet}
        variant="secondary"
        size="md"
        onPress={() => onOpen(dishId)}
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
  overline: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  mysteryTile: { backgroundColor: colors.surfaceAlt },
  mysteryMark: { ...typography.title, color: colors.textSecondary },
  arrow: { width: spacing.lg, alignItems: 'center' },
  info: { flex: 1, gap: spacing.xxs },
  level: { ...typography.overline, color: colors.textSecondary, letterSpacing: 1.2 },
  name: { ...typography.body, ...fontWeight.bold, color: colors.textPrimary },
});
