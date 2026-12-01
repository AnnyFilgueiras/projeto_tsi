import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, elevation, radius, spacing, typography } from '../../../shared/theme';
import { MOTION_DURATION_MS, Pot, focusAccessibility, useReducedMotion } from '../../../shared/ui';
import { PROFILE_COPY } from './copy';
import type { SheetError } from './sheet-error';

export interface ProfileSheetProps {
  readonly visible: boolean;
  readonly title: string;
  /**
   * Backdrop and Android back. The owner decides what they mean: nothing while saving, the
   * "Descartar alterações?" dialog when there is an unsaved change (WCAG 2.1.2: never a trap).
   */
  readonly onRequestClose: () => void;
  /** What opened the sheet: the screen reader focus goes back there on close (WCAG 2.4.3). */
  readonly returnFocusTo?: RefObject<unknown>;
  readonly children?: ReactNode;
  /** Pinned between the scrolling body and the actions, so it never scrolls out of view. */
  readonly footer?: ReactNode;
  /** Stacked full-width buttons, main action first (07-perfil.html). */
  readonly actions: ReactNode;
  /** Burnt mini pot note above the actions; the sheet stays open so nothing chosen is lost. */
  readonly error?: SheetError | null;
  /**
   * Drawn inside the same Modal, above the sheet (the discard dialog). A second Modal on top of
   * this one routes Android back and backdrop taps unreliably, so it is never a Modal of its own.
   */
  readonly overlay?: ReactNode;
  /** Lets the owner bring the reader back to the title, e.g. after "Continuar editando". */
  readonly titleRef?: RefObject<Text>;
  readonly testID?: string;
}

const HANDLE_WIDTH = 40;
const MAX_HEIGHT = '88%';

/**
 * Bottom sheet of the Profile tab. Same look as `shared/ui` `ActionSheet`, plus what UX-02 asks of
 * every sheet: focus on the title when it opens and back on the opener when it closes, vertical
 * actions and the burnt-pot error note. Kept in the feature while #138 reworks the shared sheets
 * in parallel; it should move to `shared/ui` once both have landed.
 */
export function ProfileSheet({
  visible,
  title,
  onRequestClose,
  returnFocusTo,
  children,
  footer,
  actions,
  error = null,
  overlay,
  titleRef: externalTitleRef,
  testID,
}: ProfileSheetProps) {
  const reduced = useReducedMotion();
  const ownTitleRef = useRef<Text>(null);
  const titleRef = externalTitleRef ?? ownTitleRef;

  // Same hand-off as `BottomSheet`: wait for the slide-in, otherwise TalkBack keeps the focus on
  // the element under the sheet; give it back to the opener when the sheet closes or unmounts.
  useEffect(() => {
    if (!visible) return;
    const cancel = focusAccessibility(titleRef, reduced ? undefined : MOTION_DURATION_MS);
    return () => {
      cancel();
      if (returnFocusTo) focusAccessibility(returnFocusTo);
    };
    // `reduced` only tunes the delay: left out so a settings change never bounces the focus.
  }, [visible, returnFocusTo]);

  const covered = overlay != null;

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
          accessibilityLabel={PROFILE_COPY.close}
          accessibilityRole="button"
          importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={covered}
        />
        <View
          style={styles.sheet}
          accessibilityViewIsModal={!covered}
          // While the dialog is up, the reader must not wander back into the sheet behind it.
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
          {error ? <SheetErrorNote error={error} /> : null}
          <View style={styles.actions}>{actions}</View>
        </View>
        {overlay}
      </View>
    </Modal>
  );
}

/** "PANELA QUEIMADA" is only a label; the direct sentence carries the meaning (H2). */
export function SheetErrorNote({ error }: { readonly error: SheetError }) {
  const message = PROFILE_COPY.errors[error];
  return (
    <View
      style={styles.note}
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      accessibilityLabel={message}
      testID="sheet-error"
    >
      <Pot state="burnt" size="mini" />
      <View style={styles.noteText}>
        <Text style={styles.noteOverline}>{PROFILE_COPY.burnt}</Text>
        <Text style={styles.noteMessage}>{message}</Text>
      </View>
    </View>
  );
}

export interface ConfirmDialogProps {
  readonly title: string;
  readonly children: ReactNode;
  /** Backdrop tap: the safe choice (keep editing), never the destructive one. */
  readonly onDismiss: () => void;
}

/** Centered dialog over the sheet ("Descartar alterações?"); focus starts on its title. */
export function ConfirmDialog({ title, children, onDismiss }: ConfirmDialogProps) {
  const titleRef = useRef<Text>(null);
  useEffect(() => focusAccessibility(titleRef), []);
  return (
    <View style={styles.dialogRoot}>
      <Pressable
        style={styles.backdrop}
        onPress={onDismiss}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      />
      <View style={styles.dialog} accessibilityViewIsModal testID="discard-dialog">
        <Text ref={titleRef} style={styles.dialogTitle} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.actions}>{children}</View>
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
  dialogRoot: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  dialog: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...elevation.sheet,
  },
  dialogTitle: { ...typography.title, color: colors.textPrimary },
});
