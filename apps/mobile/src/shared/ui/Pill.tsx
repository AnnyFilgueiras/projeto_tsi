import { StyleSheet, Text, View } from 'react-native';
import { colors, fontWeight, radius, spacing, typography } from '../theme';
import { Icon } from './icons/Icon';
import type { IconName } from './icons/registry';

export type PillType = 'offline' | 'unlock' | 'soon';

export interface PillProps {
  readonly type: PillType;
  readonly label: string;
  readonly icon?: IconName;
}

interface PillLook {
  readonly color: string;
  readonly background: string;
  readonly icon?: IconName;
  /** Icon before the label ("↓ Disponível offline") instead of after it. */
  readonly leadingIcon?: boolean;
}

const LOOK: Readonly<Record<PillType, PillLook>> = {
  // A downloaded recipe (08-receita.html): what it means for the user, not a network state.
  offline: {
    color: colors.primary,
    background: colors.primarySoft,
    icon: 'download',
    leadingIcon: true,
  },
  unlock: { color: colors.successUnlock, background: colors.successUnlockSoft },
  // textSecondary, not textMuted: the pair textMuted/surfaceAlt fails AA (§1.2).
  soon: { color: colors.textSecondary, background: colors.surfaceAlt },
};

/** Compact, non-interactive status label (e.g. "Offline", "Evolução", "Em breve"). */
export function Pill({ type, label, icon }: PillProps) {
  const look = LOOK[type];
  const glyph = icon ?? look.icon;
  return (
    <View style={[styles.pill, { backgroundColor: look.background }]}>
      {glyph && look.leadingIcon ? <Icon name={glyph} size={12} color={look.color} /> : null}
      <Text style={[styles.label, { color: look.color }]}>{label}</Text>
      {glyph && !look.leadingIcon ? <Icon name={glyph} size={12} color={look.color} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
  },
  label: { ...typography.overline, ...fontWeight.semibold },
});
