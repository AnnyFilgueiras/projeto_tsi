import { type Ref, useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../../../../shared/theme';
import {
  MOTION_FEEDBACK_MS,
  Pot,
  Star,
  type StarFill,
  useReducedMotionSetting,
} from '../../../../shared/ui';
import { CelebrationConfetti } from './CelebrationConfetti';
import { CELEBRATION_COPY } from './copy';

export interface ConfirmationBlockProps {
  readonly dishName: string | null;
  readonly stars: number | null;
  readonly isRepeat: boolean;
  readonly titleRef?: Ref<Text>;
}

const STAR_SIZE = 28;
const STAR_POSITIONS = [1, 2, 3, 4, 5] as const;
const POT_FRAME_WIDTH = 156;
const BURST_HEIGHT = 152;

/**
 * Block A (UX-02E, 08-receita.html): celebrating pot + one-shot confetti (first completion only),
 * header title, dish name and animated star pop-in.
 */
export function ConfirmationBlock({
  dishName,
  stars,
  isRepeat,
  titleRef,
}: ConfirmationBlockProps) {
  const reduced = useReducedMotionSetting();
  const animate = reduced === false;
  const starPop = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!animate || stars === null) {
      starPop.setValue(1);
      return;
    }
    starPop.setValue(0);
    const anim = Animated.timing(starPop, {
      toValue: 1,
      duration: MOTION_FEEDBACK_MS,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [animate, stars, starPop]);

  const title = dishName
    ? isRepeat
      ? CELEBRATION_COPY.repeatTitle
      : CELEBRATION_COPY.firstTitle
    : CELEBRATION_COPY.genericTitle;

  return (
    <View style={styles.block}>
      <View style={styles.burst}>
        <View style={styles.potFrame}>
          <Pot state="celebrate" size="hero" testID="celebration-pot" />
        </View>
        {isRepeat ? null : <CelebrationConfetti />}
      </View>

      <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {dishName ? <Text style={styles.dish}>{dishName}</Text> : null}

      {stars !== null ? (
        <Animated.View
          style={[
            styles.stars,
            {
              opacity: starPop,
              transform: [
                {
                  scale: starPop.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.6, 1],
                  }),
                },
              ],
            },
          ]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={CELEBRATION_COPY.starsA11y(stars)}
        >
          {STAR_POSITIONS.map((position) => (
            <Star key={position} fill={fillAt(position, stars)} size={STAR_SIZE} />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

function fillAt(position: number, stars: number): StarFill {
  if (stars >= position) return 'full';
  return stars >= position - 0.5 ? 'half' : 'empty';
}

const styles = StyleSheet.create({
  block: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.xs },
  burst: {
    width: '100%',
    height: BURST_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  potFrame: { width: POT_FRAME_WIDTH },
  title: { ...typography.display, color: colors.textPrimary, textAlign: 'center' },
  dish: { ...typography.subtitle, color: colors.textSecondary, textAlign: 'center' },
  stars: { flexDirection: 'row', gap: spacing.xs },
});
