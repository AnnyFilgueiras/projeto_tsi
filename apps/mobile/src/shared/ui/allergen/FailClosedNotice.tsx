import { StyleSheet, Text, View } from 'react-native';
import { borderWidth, colors, fontWeight, radius, spacing, typography } from '../../theme';
import { Icon } from '../icons/Icon';
import { FAIL_CLOSED_TITLE } from './copy';

const ICON_SIZE = 16;

/**
 * Compact, outlined reminder of a fail-closed dish inside a list card (UX-02 Cozinha). It only
 * repeats the fixed title (A06); the reason lives in the seal's sheet. Always visible, never
 * collapsible: unlike `FailClosedAlert` it does not block anything, it marks the card.
 */
export function FailClosedNotice() {
  return (
    <View style={styles.notice} testID="fail-closed-notice">
      <Icon name="warning" size={ICON_SIZE} color={colors.allergenDanger} />
      <Text style={styles.text}>{FAIL_CLOSED_TITLE}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: borderWidth.regular,
    borderColor: colors.allergenDanger,
  },
  text: { ...typography.caption, ...fontWeight.bold, flex: 1, color: colors.allergenDanger },
});
