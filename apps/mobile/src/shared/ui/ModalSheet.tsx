import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, elevation, fontWeight, radius, spacing, touchTarget, typography } from '../theme';
import { focusAccessibility } from './a11y';
import { Icon } from './icons/Icon';
import { MOTION_DURATION_MS, useReducedMotion } from './motion';

export interface ModalSheetProps {
  readonly visible: boolean;
  /** Backdrop and Android back button. */
  readonly onClose: () => void;
  readonly title: string;
  /** Small label above the title (e.g. "Hoje", "Amanhã"). */
  readonly overline?: string;
  /** Shows a "Voltar" button above the title for nested views inside the same sheet. */
  readonly onBack?: () => void;
  /** Changes whenever the internal view changes so screen-reader focus moves to the new title. */
  readonly focusKey?: string;
  /** Element that opened the sheet; screen-reader focus returns here on close. */
  readonly returnFocusTo?: RefObject<unknown>;
  /** Optional pinned footer below the scrolling body (e.g. primary action button). */
  readonly footer?: ReactNode;
  readonly children: ReactNode;
  readonly testID?: string;
}

const HANDLE_WIDTH = 40;
const MAX_HEIGHT = '88%';

/**
 * Accessible bottom sheet shell without a fixed "Fechar" footer (unlike `BottomSheet`).
 * Callers own the action buttons and internal views; the shell guarantees modal focus trapping,
 * title focus on open and view transitions (`focusKey`), Android back handling and focus return
 * (`UX-02 ACESSIBILIDADE`, WCAG 2.4.3).
 */
export function ModalSheet({
  visible,
  onClose,
  title,
  overline,
  onBack,
  focusKey,
  returnFocusTo,
  footer,
  children,
  testID,
}: ModalSheetProps) {
  const reduced = useReducedMotion();
  const titleRef = useRef<Text>(null);
  const returnFocusRef = useRef(returnFocusTo);
  returnFocusRef.current = returnFocusTo;

  useEffect(() => {
    if (!visible) return;
    const cancel = focusAccessibility(titleRef, reduced ? undefined : MOTION_DURATION_MS);
    return () => {
      cancel();
      if (returnFocusRef.current) focusAccessibility(returnFocusRef.current);
    };
    // `reduced` only tunes the delay; `returnFocusTo` is read via ref so updating the fallback
    // opener (e.g. when "Pendentes" disappears) does not bounce focus while the sheet is open.
  }, [visible]);

  useEffect(() => {
    if (!visible || focusKey === undefined) return;
    return focusAccessibility(titleRef);
  }, [visible, focusKey]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onBack ?? onClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Fechar"
          accessibilityRole="button"
        />
        <View style={styles.sheet} accessibilityViewIsModal testID={testID}>
          <View style={styles.handle} />
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
            >
              <Icon name="back" size={18} color={colors.primary} />
              <Text style={styles.backText}>Voltar</Text>
            </Pressable>
          ) : null}
          {overline ? <Text style={styles.overline}>{overline}</Text> : null}
          <Text ref={titleRef} style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.textPrimary,
    opacity: 0.4,
  },
  sheet: {
    maxHeight: MAX_HEIGHT,
    gap: spacing.sm,
    paddingHorizontal: spacing.md + spacing.xs,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    borderTopLeftRadius: radius.md,
    borderTopRightRadius: radius.md,
    backgroundColor: colors.surface,
    ...elevation.sheet,
  },
  handle: {
    alignSelf: 'center',
    width: HANDLE_WIDTH,
    height: spacing.xs,
    marginBottom: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  back: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min,
    paddingRight: spacing.sm,
    marginVertical: -spacing.xs,
  },
  backPressed: { opacity: 0.7 },
  backText: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  overline: { ...typography.caption, ...fontWeight.bold, color: colors.primary },
  title: { ...typography.title, color: colors.textPrimary },
  body: { flexGrow: 0 },
  bodyContent: { gap: spacing.sm + spacing.xxs, paddingBottom: spacing.xs },
  footer: { paddingTop: spacing.xs },
});
