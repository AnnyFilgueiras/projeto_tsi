import { useEffect, useRef, useState } from 'react';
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

const TRACK_PADDING = spacing.xxs;

/**
 * Single choice between views. The selected background slides to the tapped segment (an
 * interface transition, ≤ 300 ms; still with reduced motion). Scrolls horizontally when large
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
  const left = useRef(new Animated.Value(0)).current;
  const width = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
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

  useEffect(() => {
    if (!target) return;
    // The first placement (and every one with reduced motion) jumps: nothing was tapped yet.
    if (!placed.current || reduced) {
      placed.current = true;
      left.setValue(target.x);
      width.setValue(target.width);
      return;
    }
    // JS driver: `width` cannot run on the native driver, and both values share one view.
    const slide = Animated.parallel(
      [left, width].map((value, index) =>
        Animated.timing(value, {
          toValue: index === 0 ? target.x : target.width,
          duration: MOTION_DURATION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ),
    );
    slide.start();
    return () => slide.stop();
  }, [target, reduced, left, width]);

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
      {target ? (
        <Animated.View pointerEvents="none" style={[styles.thumb, { left, width }]} />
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
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    backgroundColor: colors.surface,
    borderRadius: INNER_RADIUS,
    ...elevation.card,
  },
  thumbLook: { backgroundColor: colors.surface, ...elevation.card },
  label: { ...typography.caption, ...fontWeight.semibold },
});
