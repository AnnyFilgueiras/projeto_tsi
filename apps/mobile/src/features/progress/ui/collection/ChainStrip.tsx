import { Fragment, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../../shared/theme';
import { Icon } from '../../../../shared/ui';
import type { CuisineDish } from '../../domain/progress-model';
import { ChainDots } from './ChainDots';
import { COLLECTION_COPY } from './copy';
import { DishTile, TILE_SIZE } from './DishTile';

export interface ChainStripProps {
  /** Dishes of the chain, level by level. */
  readonly dishes: readonly CuisineDish[];
  /** "TRILHA DE EVOLUÇÃO" alone, or "TRILHA 2" when the cuisine has more than one chain. */
  readonly title: string;
  /** Base dish next to a numbered title, so people know which trail it is. */
  readonly baseName?: string;
  readonly expanded: boolean;
  readonly onToggle: () => void;
}

// Up to 3 levels fit the card; longer chains scroll sideways instead of wrapping, so the trail
// keeps reading left to right.
const FIT_LEVELS = 3;
const STEP_SIZE = 20;
const FADE_WIDTH = 32;
const END_TOLERANCE = 4;

/** An evolution chain inside its cuisine card (UX-02F): a green strip, arrows between levels. */
export function ChainStrip({ dishes, title, baseName, expanded, onToggle }: ChainStripProps) {
  const [atEnd, setAtEnd] = useState(false);
  const done = dishes.filter((dish) => dish.completed).length;
  const scrolls = dishes.length > FIT_LEVELS;
  const heading = baseName ? `${title}, ${baseName}` : title;

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    setAtEnd(contentOffset.x + layoutMeasurement.width >= contentSize.width - END_TOLERANCE);
  };

  const row = dishes.map((dish, index) => (
    <Fragment key={dish.dishId}>
      {index > 0 ? <Step done={dishes[index - 1]?.completed ?? false} /> : null}
      <DishTile dish={dish} level={dish.level} />
    </Fragment>
  ));

  return (
    <View style={styles.strip} testID={`chain-strip-${dishes[0]?.dishId ?? 'empty'}`}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={COLLECTION_COPY.chainA11y(heading, done, dishes.length)}
        accessibilityState={{ expanded }}
        style={styles.label}
      >
        <Text style={styles.title}>
          {title}
          {baseName ? <Text style={styles.base}>{` · ${baseName}`}</Text> : null}
        </Text>
        {!expanded ? (
          <ChainDots dots={dishes.map((dish) => (dish.completed ? 'done' : 'todo'))} />
        ) : scrolls ? (
          <Text style={styles.meta} importantForAccessibility="no">
            {`${COLLECTION_COPY.levelCount(dishes.length)} →`}
          </Text>
        ) : null}
        <View style={expanded ? styles.chevronUp : styles.chevronDown}>
          <Icon name="back" size={14} color={colors.textSecondary} />
        </View>
      </Pressable>

      {expanded ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={COLLECTION_COPY.chainListA11y(
            dishes.map((dish) => dish.name ?? COLLECTION_COPY.mysteryDish),
          )}
        >
          {scrolls ? (
            <View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={TILE_SIZE + STEP_SIZE + spacing.xs * 2}
                decelerationRate="fast"
                onScroll={onScroll}
                scrollEventThrottle={16}
                contentContainerStyle={styles.row}
              >
                {row}
              </ScrollView>
              {atEnd ? null : <EdgeFade />}
            </View>
          ) : (
            <View style={styles.row}>{row}</View>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** Solid green after a cooked dish ("this unlocked the next"), dashed while it is pending. */
function Step({ done }: { done: boolean }) {
  return (
    <View style={styles.step} importantForAccessibility="no-hide-descendants">
      <Svg width={STEP_SIZE} height={STEP_SIZE} viewBox="0 0 20 20">
        <Path
          d="M3 10h13M11 5l5 5-5 5"
          fill="none"
          stroke={done ? colors.primary : colors.control}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={done ? undefined : '3 3'}
        />
      </Svg>
    </View>
  );
}

/** Hint that the strip goes on: the next tile fades out at the right edge until the end. */
function EdgeFade() {
  return (
    <View pointerEvents="none" style={styles.fade} importantForAccessibility="no-hide-descendants">
      <Svg width={FADE_WIDTH} height="100%">
        <Defs>
          <LinearGradient id="chainFade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={colors.primarySoft} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.primarySoft} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#chainFade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  label: {
    minHeight: touchTarget.min,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  title: {
    ...typography.overline,
    color: colors.primary,
    letterSpacing: 1,
    flexShrink: 1,
    flexGrow: 1,
  },
  base: { ...fontWeight.semibold, color: colors.textPrimary, letterSpacing: 0 },
  meta: { ...typography.overline, color: colors.textSecondary },
  chevronDown: { transform: [{ rotate: '-90deg' }] },
  chevronUp: { transform: [{ rotate: '90deg' }] },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  step: { height: TILE_SIZE, justifyContent: 'center' },
  fade: { position: 'absolute', top: 0, right: 0, bottom: 0, width: FADE_WIDTH },
});
