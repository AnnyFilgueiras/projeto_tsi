import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import { MOTION_DURATION_MS, Pot, type PotState, useReducedMotion } from '../../../../shared/ui';

export interface PotStripProps {
  readonly pot: PotState;
  /** Remounts the pot so a repeated `gulp` plays again. */
  readonly potKey?: number;
  /** The mini pot's box, measured by the flag flight. */
  readonly potRef?: Ref<View>;
  /** Short uppercase label ("FORA DA PANELA", "PANELA QUEIMADA"). */
  readonly head: string;
  readonly body: string;
  /** Red label: errors and the missing consent. */
  readonly alert?: boolean;
  /** Decorative icons of the last picks; dropped at large font sizes, the text says the same. */
  readonly tokens?: readonly { readonly key: string; readonly node: ReactNode }[];
  /** Picks beyond the shown tokens ("+2"). */
  readonly extra?: number;
}

// Past this system font scale the tokens would squeeze the summary into one word per line.
const TOKENS_MAX_FONT_SCALE = 1.5;

/**
 * The footer summary of steps 2 and 3 (UX-02): the mini pot, a label and what is in the pot. The
 * pot and the tokens are decorative; the text carries the state, and the step announces its
 * changes (WCAG 4.1.3) so the focus never leaves the button.
 */
export function PotStrip({
  pot,
  potKey,
  potRef,
  head,
  body,
  alert = false,
  tokens = [],
  extra = 0,
}: PotStripProps) {
  const { fontScale } = useWindowDimensions();
  const showTokens = !alert && tokens.length > 0 && fontScale < TOKENS_MAX_FONT_SCALE;

  return (
    <View style={styles.strip}>
      <View ref={potRef} collapsable={false}>
        <Pot key={potKey} state={pot} size="mini" />
      </View>
      <View style={styles.text}>
        <Text style={[styles.head, alert && styles.headAlert]}>{head}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      {showTokens ? (
        <View
          style={styles.tokens}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {tokens.map(({ key, node }) => (
            <Token key={key}>{node}</Token>
          ))}
          {extra > 0 ? (
            <Token>
              <Text style={styles.extra}>+{extra}</Text>
            </Token>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const POP_FROM = 0.6;

/** A token pops in when it joins the strip (none with reduced motion). */
function Token({ children }: { readonly children: ReactNode }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(reduced ? 1 : POP_FROM)).current;

  useEffect(() => {
    if (reduced) {
      scale.setValue(1);
      return;
    }
    const animation = Animated.timing(scale, {
      toValue: 1,
      duration: MOTION_DURATION_MS,
      easing: Easing.out(Easing.back(2)),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, scale]);

  return (
    <Animated.View style={[styles.token, { transform: [{ scale }] }]}>{children}</Animated.View>
  );
}

/** Plain hint above the footer button when there is nothing to summarize yet. */
export function FooterHint({ children }: { readonly children: string }) {
  return <Text style={styles.hint}>{children}</Text>;
}

const TOKEN = 30;

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - spacing.xs,
    minHeight: 52,
  },
  text: { flex: 1, minWidth: 0 },
  head: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  headAlert: { color: colors.danger },
  body: { ...typography.caption, color: colors.textPrimary },
  tokens: { flexDirection: 'row', paddingLeft: spacing.sm },
  token: {
    width: TOKEN,
    height: TOKEN,
    marginLeft: -spacing.sm,
    borderRadius: radius.pill,
    borderWidth: borderWidth.regular,
    borderColor: colors.background,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extra: { ...typography.overline, ...fontWeight.bold, color: colors.primary },
  hint: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
});
