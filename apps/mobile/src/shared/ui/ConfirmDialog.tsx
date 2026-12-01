import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, elevation, radius, spacing, typography } from '../theme';
import { focusAccessibility } from './a11y';

export interface ConfirmDialogProps {
  readonly title: string;
  /** Stacked full-width buttons, main action first. */
  readonly children: ReactNode;
  /** Backdrop tap: the safe choice (keep editing), never the destructive one. */
  readonly onDismiss: () => void;
}

/**
 * Centered dialog ("Descartar alterações?") drawn over its owner, focus on its title. It is a
 * plain absolute layer, not a Modal: inside a sheet's Modal, a second Modal routes Android back
 * and backdrop taps unreliably, so the owner keeps handling back itself.
 */
export function ConfirmDialog({ title, children, onDismiss }: ConfirmDialogProps) {
  const titleRef = useRef<Text>(null);
  useEffect(() => focusAccessibility(titleRef), []);
  return (
    <View style={styles.root}>
      <Pressable
        style={styles.backdrop}
        onPress={onDismiss}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      />
      <View style={styles.dialog} accessibilityViewIsModal testID="discard-dialog">
        <Text ref={titleRef} style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.actions}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.textPrimary, opacity: 0.4 },
  dialog: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...elevation.sheet,
  },
  title: { ...typography.title, color: colors.textPrimary },
  actions: { gap: spacing.sm },
});
