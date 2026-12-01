import { ALLERGEN_CODES, type AllergenCode } from '@panelada/allergen-rules/rules';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { foldForSearch } from '../../../../shared/format';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import {
  ALLERGEN_GROUPS,
  ALLERGEN_LABELS,
  AllergenGroupIcon,
  SearchField,
  SelectableRow,
} from '../../../../shared/ui';

export interface AllergenPickerProps {
  readonly selected: readonly AllergenCode[];
  readonly onToggle: (code: AllergenCode) => void;
  /** Codes left out of the list (the Profile hides restrictions that are already active). */
  readonly hidden?: readonly AllergenCode[];
  /** Locks every chip while a save is in flight. */
  readonly disabled?: boolean;
  /** The picker sits on a `surface` sheet (Profile); see `SelectableRow.onSurface`. */
  readonly onSurface?: boolean;
}

const SEARCH = 'Buscar alérgeno ou intolerância';

/**
 * Search + grouped chips over the 19 controlled codes (A7, ux-onda1a §1.4), restyled by UX-02
 * (#137): each group has its icon and a count of picks, each chip its name with the kind below.
 * Shared by onboarding and the Profile's "Adicionar restrição" (#78). Selected chips stay visible
 * whatever the search, so a filter never hides what the user already picked.
 */
export function AllergenPicker({
  selected,
  onToggle,
  hidden = NONE,
  disabled = false,
  onSurface = false,
}: AllergenPickerProps) {
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const term = foldForSearch(query.trim());
    const visible = ALLERGEN_CODES.filter((code) => {
      if (hidden.includes(code)) return false;
      if (!term || selected.includes(code)) return true;
      const { label, kind, group } = ALLERGEN_LABELS[code];
      return foldForSearch(`${label} ${kind ?? ''} ${group} ${code}`).includes(term);
    });
    return ALLERGEN_GROUPS.map((group) => ({
      group,
      codes: visible.filter((code) => ALLERGEN_LABELS[code].group === group),
    })).filter(({ codes }) => codes.length > 0);
  }, [query, selected, hidden]);

  return (
    <View style={styles.picker}>
      <SearchField value={query} onChangeText={setQuery} placeholder={SEARCH} />
      {groups.length === 0 ? (
        <Text style={styles.empty}>Nenhum alérgeno com esse nome.</Text>
      ) : (
        groups.map(({ group, codes }, index) => {
          const picks = codes.filter((code) => selected.includes(code)).length;
          return (
            <View key={group} style={[styles.group, index > 0 && styles.divided]}>
              <View style={styles.groupHead}>
                <AllergenGroupIcon group={group} />
                <Text
                  style={styles.groupTitle}
                  accessibilityRole="header"
                  accessibilityLabel={picks > 0 ? `${group}, ${marked(picks)}` : group}
                >
                  {group}
                </Text>
                {picks > 0 ? (
                  <View
                    style={styles.count}
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    <Text style={styles.countText}>{picks}</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.chips}>
                {codes.map((code) => {
                  const { name, kind } = ALLERGEN_LABELS[code];
                  return (
                    <SelectableRow
                      key={code}
                      title={name}
                      detail={kind}
                      selected={selected.includes(code)}
                      onPress={() => onToggle(code)}
                      disabled={disabled}
                      onSurface={onSurface}
                      pop
                    />
                  );
                })}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const NONE: readonly AllergenCode[] = [];

function marked(n: number): string {
  return n === 1 ? '1 marcado' : `${n} marcados`;
}

const styles = StyleSheet.create({
  picker: { gap: spacing.xs },
  group: { gap: spacing.sm + spacing.xxs, paddingVertical: spacing.md - spacing.xxs },
  divided: { borderTopWidth: borderWidth.divider, borderTopColor: colors.border },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm + spacing.xxs },
  groupTitle: { ...typography.button, ...fontWeight.bold, flex: 1, color: colors.textPrimary },
  count: {
    minWidth: spacing.lg,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
  },
  countText: { ...typography.overline, color: colors.onPrimary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  empty: { ...typography.body, color: colors.textSecondary, paddingVertical: spacing.md },
});
