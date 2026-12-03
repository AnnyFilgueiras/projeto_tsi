import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, radius, spacing, touchTarget, typography } from '../theme';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/registry';

export interface TabBarItem {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly active: boolean;
  /** Discreet novelty dot (§1.1 rule 4) — never a pending counter. */
  readonly hasNews?: boolean;
  readonly onPress: () => void;
}

export interface TabBarProps {
  readonly items: readonly TabBarItem[];
  /** Bottom safe-area inset, supplied by the router adapter. */
  readonly bottomInset?: number;
}

const NEWS_DOT_SIZE = 9;
const INDICATOR_HEIGHT = 3;
const INDICATOR_WIDTH = spacing.xl + spacing.xs;
const PILL_WIDTH = touchTarget.comfortable;
const PILL_HEIGHT = spacing.xl;

/** Presentational bottom bar: icon + label always visible. Navigation wiring lives in `app/`. */
export function TabBar({ items, bottomInset = 0 }: TabBarProps) {
  return (
    <View style={[styles.bar, { paddingBottom: bottomInset }]} accessibilityRole="tablist">
      {items.map((item) => {
        const tint = item.active ? colors.primary : colors.textMuted;
        return (
          <Pressable
            key={item.key}
            onPress={item.onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: item.active }}
            accessibilityLabel={item.hasNews ? `${item.label}, novidade` : item.label}
            style={styles.tab}
            testID={`tab-${item.key}`}
          >
            {/* WCAG 1.4.1: top bar + pill + bold weight distinguish the active tab without relying on color alone. */}
            {item.active ? (
              <View style={styles.indicator} testID={`tab-${item.key}-indicator`} />
            ) : null}
            <View
              style={[styles.iconPill, item.active && styles.iconPillActive]}
              testID={`tab-${item.key}-pill`}
            >
              <View>
                <Icon name={item.icon} color={tint} />
                {item.hasNews ? <View style={styles.dot} testID={`tab-${item.key}-news`} /> : null}
              </View>
            </View>
            {/* Four tabs share the width: at 200% font a label like "Descobrir" would break mid-word,
                so it shrinks just enough to fit one line instead (§1.6, #135). */}
            <Text
              style={[styles.label, item.active ? styles.labelActive : styles.labelInactive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  tab: {
    flex: 1,
    minHeight: touchTarget.comfortable + spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xxs,
  },
  indicator: {
    position: 'absolute',
    top: 0,
    width: INDICATOR_WIDTH,
    height: INDICATOR_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  iconPill: {
    width: PILL_WIDTH,
    height: PILL_HEIGHT,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: colors.primarySoft,
  },
  label: { ...typography.overline },
  labelActive: { ...fontWeight.bold, color: colors.primary },
  labelInactive: { ...fontWeight.regular, color: colors.textMuted },
  dot: {
    position: 'absolute',
    top: -spacing.xxs,
    right: -spacing.xs,
    width: NEWS_DOT_SIZE,
    height: NEWS_DOT_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
});
