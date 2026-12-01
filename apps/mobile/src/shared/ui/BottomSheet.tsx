import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, elevation, radius, spacing, typography } from '../theme';
import { focusAccessibility } from './a11y';
import { Button } from './Button';
import { MOTION_DURATION_MS, useReducedMotion } from './motion';

export interface BottomSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly title: string;
  /** Small label above the title (e.g. "Trocas seguras"). */
  readonly overline?: string;
  readonly children: ReactNode;
  /** What opened the sheet (e.g. the seal): the screen reader focus goes back there on close. */
  readonly returnFocusTo?: RefObject<unknown>;
  readonly testID?: string;
}

const HANDLE_WIDTH = 40;
const MAX_HEIGHT = '85%';

/**
 * Short contextual sheet (swaps, seal meaning). Closes by the "Fechar" button, the backdrop or the
 * Android back gesture; screen readers stay inside it while open, start on its title and return
 * to `returnFocusTo` when it closes (UX-02 ACESSIBILIDADE, WCAG 2.4.3).
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  overline,
  children,
  returnFocusTo,
  testID,
}: BottomSheetProps) {
  const reduced = useReducedMotion();
  const titleRef = useRef<Text>(null);

  // Runs on open; the cleanup runs on close or when the owner unmounts the open sheet.
  useEffect(() => {
    if (!visible) return;
    // Wait for the slide-in, otherwise TalkBack keeps the focus on the element under the sheet.
    const cancel = focusAccessibility(titleRef, reduced ? undefined : MOTION_DURATION_MS);
    return () => {
      cancel();
      if (returnFocusTo) focusAccessibility(returnFocusTo);
    };
    // `reduced` only tunes the delay: left out so a settings change never bounces the focus.
  }, [visible, returnFocusTo]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onClose}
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
          {overline ? <Text style={styles.overline}>{overline}</Text> : null}
          <Text ref={titleRef} style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {children}
          </ScrollView>
          <Button label="Fechar" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.textPrimary, opacity: 0.4 },
  sheet: {
    maxHeight: MAX_HEIGHT,
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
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
  overline: { ...typography.overline, color: colors.textSecondary, textTransform: 'uppercase' },
  title: { ...typography.subtitle, color: colors.textPrimary },
  body: { flexGrow: 0 },
  bodyContent: { gap: spacing.sm, paddingBottom: spacing.sm },
});
