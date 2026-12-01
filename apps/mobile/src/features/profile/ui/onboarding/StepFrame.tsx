import { type ReactNode, type Ref, useEffect, useRef } from 'react';
import { BackHandler, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, spacing, typography } from '../../../../shared/theme';
import { IconButton, ProgressBar, focusAccessibility } from '../../../../shared/ui';
import { ONBOARDING_COPY } from './copy';

export const STEP_COUNT = 3;

/**
 * The step title as a screen-reader heading carrying the step count ("Passo 2 de 3. …"), with the
 * focus moved to it when the step opens (WCAG 2.4.2, 2.4.3).
 */
export function StepHeading({
  step,
  title,
  variant = 'title',
}: {
  readonly step: 1 | 2 | 3;
  readonly title: string;
  /** `display`: the large centered title under the welcome pot. */
  readonly variant?: 'title' | 'display';
}) {
  const ref = useRef<Text>(null);
  useEffect(() => focusAccessibility(ref), []);
  return (
    <Text
      ref={ref}
      style={variant === 'display' ? styles.display : styles.title}
      accessibilityRole="header"
      accessibilityLabel={`${ONBOARDING_COPY.stepOf(step, STEP_COUNT)}. ${title}`}
    >
      {title}
    </Text>
  );
}

export interface StepFrameProps {
  readonly step: 1 | 2 | 3;
  /** Rendered as the first line of content; step 1 omits it and places a `StepHeading` itself. */
  readonly title?: string;
  readonly onBack?: () => void;
  /** While saving: the back button disappears (keeping its slot) and Android back is ignored. */
  readonly locked?: boolean;
  readonly children: ReactNode;
  /** Pinned below the scrolling content, where the thumb rests. */
  readonly footer?: ReactNode;
  /** Lets a step bring an inline message below the fold into view. */
  readonly scrollRef?: Ref<ScrollView>;
  /** Drawn over everything without catching touches (flags flying to the pot). */
  readonly overlay?: ReactNode;
}

/**
 * Shared frame of the three onboarding steps: progress on top (visual only; the step count is read
 * with the title), scrolling content and a fixed footer for the main action. Android back does
 * what the back button does.
 */
export function StepFrame({
  step,
  title,
  onBack,
  locked = false,
  children,
  footer,
  scrollRef,
  overlay,
}: StepFrameProps) {
  useEffect(() => {
    if (!onBack && !locked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!locked) onBack?.();
      return true;
    });
    return () => subscription.remove();
  }, [onBack, locked]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.back}>
          {onBack && !locked ? (
            <IconButton icon="back" accessibilityLabel={ONBOARDING_COPY.back} onPress={onBack} />
          ) : null}
        </View>
        <View style={styles.progress}>
          <ProgressBar
            value={step / STEP_COUNT}
            accessibilityLabel={ONBOARDING_COPY.stepOf(step, STEP_COUNT)}
          />
        </View>
      </View>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {title ? <StepHeading step={step} title={title} /> : null}
        {children}
      </ScrollView>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
      {overlay ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {overlay}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
const BACK_SLOT = 48;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  // Fixed slot so the bar does not jump when the back button appears or hides while saving.
  back: { width: BACK_SLOT, height: BACK_SLOT, justifyContent: 'center' },
  progress: { flex: 1, marginRight: BACK_SLOT },
  title: { ...typography.title, color: colors.textPrimary },
  display: { ...typography.display, color: colors.textPrimary, textAlign: 'center' },
  content: { flexGrow: 1, padding: spacing.lg, paddingTop: spacing.md, gap: spacing.md },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm + spacing.xs,
    paddingBottom: spacing.lg,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
});
