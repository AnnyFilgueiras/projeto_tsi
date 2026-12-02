import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, elevation, radius, spacing, typography } from '../theme';
import { focusAccessibility } from './a11y';
import { MOTION_DURATION_MS, useReducedMotion } from './motion';
import { POT_COPY, Pot } from './pot';

export interface ActionSheetProps {
  readonly visible: boolean;
  readonly title: string;
  /**
   * Backdrop and Android back. The owner decides what they mean: nothing while saving, a discard
   * dialog when there is an unsaved change (WCAG 2.1.2: never a trap).
   */
  readonly onRequestClose: () => void;
  /** What opened the sheet: the screen reader focus goes back there on close (WCAG 2.4.3). */
  readonly returnFocusTo?: RefObject<unknown>;
  readonly children?: ReactNode;
  /** Pinned between the scrolling body and the actions, so it never scrolls out of view. */
  readonly footer?: ReactNode;
  /** Stacked full-width buttons, main action first. */
  readonly actions: ReactNode;
  /** Burnt mini pot note above the actions; the sheet stays open so nothing chosen is lost. */
  readonly errorMessage?: string | null;
  /**
   * Drawn inside the same Modal, above the sheet (e.g. `ConfirmDialog`). A second Modal on top of
   * this one routes Android back and backdrop taps unreliably, so it is never a Modal of its own.
   */
  readonly overlay?: ReactNode;
  /** Lets the owner bring the reader back to the title manually when needed. */
  readonly titleRef?: RefObject<Text>;
  readonly testID?: string;
}

const HANDLE_WIDTH = 40;
const MAX_HEIGHT = '88%';

/**
 * Decision bottom sheet with stacked actions, an optional burnt-pot error note and an in-modal
 * `overlay` slot (e.g. `ConfirmDialog`). Unlike `BottomSheet` (read-only contextual info with a
 * fixed "Fechar") and `ModalSheet` (multi-view sheet with `overline`/`onBack`/`focusKey`), the
 * caller owns the stacked action buttons and close policy.
 *
 * Moves screen-reader focus to the title on open (and when an `overlay` dismisses while the sheet
 * stays open) and returns it to `returnFocusTo` on close or unmount (WCAG 2.4.3).
 */
export function ActionSheet({
  visible,
  title,
  onRequestClose,
  returnFocusTo,
  children,
  footer,
  actions,
  errorMessage = null,
  overlay,
  titleRef: externalTitleRef,
  testID,
}: ActionSheetProps) {
  const reduced = useReducedMotion();
  const ownTitleRef = useRef<Text>(null);
  const titleRef = externalTitleRef ?? ownTitleRef;
  const returnFocusRef = useRef(returnFocusTo);
  returnFocusRef.current = returnFocusTo;

  const covered = overlay != null;
  const wasCoveredRef = useRef(covered);

  // Wait for the slide-in, otherwise TalkBack keeps the focus on the element under the sheet; give
  // it back to the opener when the sheet closes or unmounts.
  useEffect(() => {
    if (!visible) return;
    const cancel = focusAccessibility(titleRef, reduced ? undefined : MOTION_DURATION_MS);
    return () => {
      cancel();
      if (returnFocusRef.current) focusAccessibility(returnFocusRef.current);
    };
    // `reduced` only tunes the delay; `returnFocusTo` is read via ref so updating it while open
    // never bounces screen-reader focus out of the sheet.
  }, [visible]);

  // When an overlay (e.g. ConfirmDialog) unmounts while the sheet stays open, bring TalkBack back
  // to the sheet title so focus does not fall to the window root (WCAG 2.4.3).
  useEffect(() => {
    const wasCovered = wasCoveredRef.current;
    wasCoveredRef.current = covered;
    if (visible && wasCovered && !covered) {
      return focusAccessibility(titleRef);
    }
  }, [visible, covered]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : 'slide'}
      onRequestClose={onRequestClose}
      statusBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onRequestClose}
          accessibilityLabel="Fechar"
          accessibilityRole="button"
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={covered}
        />
        <View
          style={styles.sheet}
          accessibilityViewIsModal={!covered}
          // While the overlay is up, the reader must not wander back into the sheet behind it.
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={covered}
          testID={testID}
        >
          <View style={styles.handle} />
          <Text ref={titleRef} style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {children ? (
            <ScrollView
              style={styles.body}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : null}
          {footer}
          {errorMessage ? <SheetErrorNote message={errorMessage} /> : null}
          <View style={styles.actions}>{actions}</View>
        </View>
        {overlay}
      </View>
    </Modal>
  );
}

export interface SheetErrorNoteProps {
  readonly message: string;
  readonly testID?: string;
}

/** "PANELA QUEIMADA" is only a label; the direct sentence carries the meaning (H2). */
export function SheetErrorNote({ message, testID = 'sheet-error' }: SheetErrorNoteProps) {
  return (
    <View
      style={styles.note}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      accessibilityLabel={message}
      testID={testID}
    >
      <Pot state="burnt" size="mini" />
      <View style={styles.noteText}>
        <Text style={styles.noteOverline}>{POT_COPY.burntOverline}</Text>
        <Text style={styles.noteMessage}>{message}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.textPrimary, opacity: 0.4 },
  sheet: {
    maxHeight: MAX_HEIGHT,
    gap: spacing.md,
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
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  title: { ...typography.title, color: colors.textPrimary },
  body: { flexGrow: 0 },
  bodyContent: { gap: spacing.md },
  actions: { gap: spacing.sm },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  noteText: { flex: 1, gap: spacing.xxs },
  noteOverline: { ...typography.overline, color: colors.danger },
  noteMessage: { ...typography.caption, color: colors.textPrimary },
});
