import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { colors, elevation, fontWeight, radius, spacing, touchTarget, typography } from '../theme';
import { MOTION_DURATION_MS, useReducedMotion } from './motion';

export interface SegmentOption {
  readonly key: string;
  readonly label: string;
}

export interface SegmentedControlProps {
  readonly options: readonly SegmentOption[];
  readonly selectedKey: string;
  readonly onChange: (key: string) => void;
  readonly accessibilityLabel?: string;
}

interface Slot {
  readonly x: number;
  readonly width: number;
}

interface Move {
  readonly key: string;
  readonly from: Slot;
  readonly to: Slot;
  /** 0 → `from`, 1 → `to`. A fresh value per move, so its first frame is already `from`. */
  readonly progress: Animated.Value;
  readonly animate: boolean;
}

const TRACK_PADDING = spacing.xxs;

/**
 * Single choice between views. The selected background slides to the tapped segment (an
 * interface transition, ≤ 300 ms, on the native driver; still with reduced motion). Scrolls horizontally when large
 * system fonts no longer fit.
 */
export function SegmentedControl({
  options,
  selectedKey,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps) {
  const reduced = useReducedMotion();
  const [slots, setSlots] = useState<Readonly<Record<string, Slot>>>({});
  const scroller = useRef<ScrollView>(null);
  const viewport = useRef({ x: 0, width: 0 });
  const target = slots[selectedKey];

  // At 200% font the segments scroll; the chosen one is scrolled into view (UX-02 ACESSIBILIDADE).
  useEffect(() => {
    const { x, width: visible } = viewport.current;
    if (!target || visible === 0) return;
    if (target.x < x) {
      scroller.current?.scrollTo({ x: Math.max(0, target.x - TRACK_PADDING), animated: !reduced });
    } else if (target.x + target.width > x + visible) {
      scroller.current?.scrollTo({
        x: target.x + target.width - visible + TRACK_PADDING,
        animated: !reduced,
      });
    }
  }, [target, reduced]);

  // Derived during render, so the thumb's new width and the start of its slide reach the screen in
  // the same commit: set later in an effect, one frame would show the new width at the old place.
  const [move, setMove] = useState<Move | null>(null);
  if (target && move?.to !== target) {
    // The first placement, a re-measure of the same segment and reduced motion all jump.
    const animate = move !== null && move.key !== selectedKey && !reduced;
    setMove({
      key: selectedKey,
      from: move?.to ?? target,
      to: target,
      progress: new Animated.Value(animate ? 0 : 1),
      animate,
    });
  }

  // Native driver, transforms only: a JS-driven `left`/`width` stuttered and flashed back whenever
  // the newly chosen view's render held the JS thread (Kitchen "Em preparo", Collection lists).
  useEffect(() => {
    if (!move?.animate) return;
    const slide = Animated.timing(move.progress, {
      toValue: 1,
      duration: MOTION_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    slide.start();
    return () => slide.stop();
  }, [move]);

  const thumbStyle = useMemo(() => {
    if (!move) return null;
    const { from, to, progress } = move;
    const startScale = from.width / to.width;
    // scaleX grows from the centre, so the shift puts the left edge on `from.x` at the start.
    // Both ends are linear in `progress`, so the left edge and width interpolate exactly.
    const startShift = from.x - (to.width * (1 - startScale)) / 2;
    return {
      width: to.width,
      transform: [
        {
          translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [startShift, to.x] }),
        },
        { scaleX: progress.interpolate({ inputRange: [0, 1], outputRange: [startScale, 1] }) },
      ],
    };
  }, [move]);

  return (
    <ScrollView
      ref={scroller}
      horizontal
      onLayout={({ nativeEvent }) => {
        viewport.current = { ...viewport.current, width: nativeEvent.layout.width };
      }}
      onScroll={({ nativeEvent }) => {
        viewport.current = { ...viewport.current, x: nativeEvent.contentOffset.x };
      }}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      style={styles.track}
      contentContainerStyle={styles.content}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {thumbStyle ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, thumbStyle]}
          testID="segment-thumb"
        />
      ) : null}
      {options.map((option) => {
        const selected = option.key === selectedKey;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            onLayout={({ nativeEvent: { layout } }) =>
              setSlots((current) => {
                const known = current[option.key];
                if (known && known.x === layout.x && known.width === layout.width) return current;
                return { ...current, [option.key]: { x: layout.x, width: layout.width } };
              })
            }
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            // Until the slider is measured, the selected segment draws its own background.
            style={[styles.segment, selected && !target && styles.thumbLook]}
            testID={`segment-${option.key}`}
          >
            <Text
              style={[styles.label, { color: selected ? colors.primary : colors.textSecondary }]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

// Concentric corners: the inner radius is the outer one minus the gap between them, otherwise the
// selected segment's corners do not follow the track's.
const INNER_RADIUS = radius.md - TRACK_PADDING;

const styles = StyleSheet.create({
  track: { flexGrow: 0, backgroundColor: colors.surfaceAlt, borderRadius: radius.md },
  content: { flexGrow: 1, padding: TRACK_PADDING, gap: TRACK_PADDING },
  segment: {
    flexGrow: 1,
    minHeight: touchTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: INNER_RADIUS,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    backgroundColor: colors.surface,
    borderRadius: INNER_RADIUS,
    ...elevation.card,
  },
  thumbLook: { backgroundColor: colors.surface, ...elevation.card },
  label: { ...typography.caption, ...fontWeight.semibold },
});
