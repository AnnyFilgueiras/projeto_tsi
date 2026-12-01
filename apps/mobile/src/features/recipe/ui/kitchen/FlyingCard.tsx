import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { DishThumb, MOTION_FEEDBACK_MS } from '../../../../shared/ui';

export interface FlightRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Flight {
  readonly name: string;
  readonly photoUri: string | null;
  /** Card box and target point, both relative to the screen root that draws the overlay. */
  readonly from: FlightRect;
  readonly to: { readonly x: number; readonly y: number };
}

export interface FlyingCardProps {
  readonly flight: Flight;
  readonly onLanded: () => void;
}

// Same arc as 05-cozinha.html: up and over at mid-flight, shrinking into the "Em preparo" tab.
const ARC_LIFT = 20;
const EASE = Easing.bezier(0.45, 0, 0.6, 1);

/**
 * Copy of the candidate card that flies to the "Em preparo" tab in 500 ms (feedback band, §1.6)
 * after "Cozinhar" succeeds. Only drawn when motion is allowed; never touchable, never read.
 */
export function FlyingCard({ flight, onLanded }: FlyingCardProps) {
  const t = useRef(new Animated.Value(0)).current;
  const landed = useRef(onLanded);
  landed.current = onLanded;

  useEffect(() => {
    const animation = Animated.timing(t, {
      toValue: 1,
      duration: MOTION_FEEDBACK_MS,
      easing: EASE,
      useNativeDriver: true,
    });
    animation.start(() => landed.current());
    return () => animation.stop();
  }, [t]);

  const { from, to } = flight;
  const dx = to.x - (from.x + from.width / 2);
  const dy = to.y - (from.y + from.height / 2);
  const path = (values: number[]) =>
    t.interpolate({ inputRange: [0, 0.5, 1], outputRange: values });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="flying-card"
      style={[
        styles.card,
        {
          left: from.x,
          top: from.y,
          width: from.width,
          height: from.height,
          opacity: path([1, 1, 0.3]),
          transform: [
            { translateX: path([0, dx * 0.4, dx]) },
            { translateY: path([0, dy * 0.5 - ARC_LIFT, dy]) },
            { scale: path([1, 0.55, 0.12]) },
            {
              rotate: t.interpolate({
                inputRange: [0, 0.5, 1],
                outputRange: ['0deg', '-3deg', '0deg'],
              }),
            },
          ],
        },
      ]}
    >
      <View style={styles.row}>
        <DishThumb image={flight.photoUri ? { uri: flight.photoUri } : undefined} />
        <Text style={styles.name} numberOfLines={2}>
          {flight.name}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    zIndex: 10,
    padding: spacing.sm + spacing.xs,
    overflow: 'hidden',
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.primaryOutline,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + spacing.xs },
  name: { ...typography.subtitle, ...fontWeight.bold, flex: 1, color: colors.textPrimary },
});
