import { type RefObject, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { foldForSearch } from '../../../shared/format';
import { colors, spacing, typography } from '../../../shared/theme';
import {
  Button,
  ConfirmDialog,
  CuisineFlag,
  SearchField,
  SelectableRow,
  cuisineOrigin,
  focusAccessibility,
  regionLabel,
} from '../../../shared/ui';
import { type CuisineOption, preferencesDiffer } from '../domain/save-culinary-preferences';
import { PROFILE_COPY } from './copy';
import { ProfileSheet } from './ProfileSheet';
import type { SheetError } from './sheet-error';

export interface CuisinesSheetProps {
  readonly cuisines: readonly CuisineOption[];
  /** The saved choice; the sheet edits a copy of it and sends the whole list at once. */
  readonly saved: readonly string[];
  readonly busy: boolean;
  readonly error: SheetError | null;
  readonly returnFocusTo?: RefObject<unknown>;
  readonly onSave: (cuisineIds: readonly string[]) => void;
  readonly onClose: () => void;
}

interface Row {
  readonly cuisine: CuisineOption;
  readonly detail: string;
}

/**
 * Batch editor of the culinary preferences (RN10, 07-perfil.html "Editar cozinhas"): the list
 * and search of onboarding step 3, one `PUT /v1/profile/preferences` on "Salvar" instead of one
 * call per tap. "Salvar" only appears with a change, and leaving with one (Cancelar, backdrop,
 * Android back) asks "Descartar alterações?".
 *
 * The owner mounts it only while open, so every opening starts from `saved` and a discarded edit
 * never comes back; a reload behind the open sheet does not wipe what is being edited either.
 */
export function CuisinesSheet({
  cuisines,
  saved,
  busy,
  error,
  returnFocusTo,
  onSave,
  onClose,
}: CuisinesSheetProps) {
  const [chosen, setChosen] = useState<readonly string[]>(saved);
  const [query, setQuery] = useState('');
  const [confirming, setConfirming] = useState(false);
  const titleRef = useRef<Text>(null);

  // The dialog held the reader's focus and is about to unmount: put it back on the sheet title,
  // or TalkBack falls to the window root (WCAG 2.4.3).
  function keepEditing() {
    setConfirming(false);
    focusAccessibility(titleRef);
  }

  const dirty = preferencesDiffer(saved, chosen);

  const rows = useMemo<readonly Row[]>(
    () =>
      cuisines.map((cuisine) => {
        const { country } = cuisineOrigin(cuisine.id);
        const region = regionLabel(cuisine.continents);
        return { cuisine, detail: [country, region].filter(Boolean).join(', ') };
      }),
    [cuisines],
  );

  const visibleRows = useMemo(() => {
    const term = foldForSearch(query.trim());
    if (!term) return rows;
    // Marked rows stay visible whatever the search, so a filter never hides a choice.
    return rows.filter(
      ({ cuisine, detail }) =>
        chosen.includes(cuisine.id) || foldForSearch(`${cuisine.name} ${detail}`).includes(term),
    );
  }, [rows, query, chosen]);

  function toggle(id: string) {
    setChosen((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  // The single exit path for backdrop, Android back, "Cancelar" and "Fechar".
  function requestClose() {
    if (busy) return;
    if (confirming) {
      // Back while the dialog is up means "Continuar editando", never a silent discard.
      keepEditing();
      return;
    }
    if (dirty) {
      setConfirming(true);
      return;
    }
    onClose();
  }

  function save() {
    // Catalog order, so the card shows the flags in the same order as the list. Ids no longer in
    // the catalog are kept: dropping them silently would change the profile behind the person.
    const known = new Set(cuisines.map((c) => c.id));
    onSave([
      ...cuisines.filter((c) => chosen.includes(c.id)).map((c) => c.id),
      ...chosen.filter((id) => !known.has(id)),
    ]);
  }

  return (
    <ProfileSheet
      visible
      title={PROFILE_COPY.cuisines}
      onRequestClose={requestClose}
      returnFocusTo={returnFocusTo}
      titleRef={titleRef}
      error={busy ? null : error}
      testID="cuisines-sheet"
      overlay={
        confirming ? (
          <ConfirmDialog title={PROFILE_COPY.discardTitle} onDismiss={keepEditing}>
            <Button
              label={PROFILE_COPY.discard}
              variant="dangerFilled"
              size="lg"
              onPress={() => {
                setConfirming(false);
                onClose();
              }}
            />
            <Button
              label={PROFILE_COPY.keepEditing}
              variant="secondary"
              size="lg"
              onPress={keepEditing}
            />
          </ConfirmDialog>
        ) : null
      }
      actions={
        dirty ? (
          <>
            <Button
              label={error ? PROFILE_COPY.retry : PROFILE_COPY.save}
              variant={error ? 'dangerFilled' : 'primary'}
              size="lg"
              onPress={save}
              loadingLabel={busy ? PROFILE_COPY.saving : undefined}
            />
            <Button
              label={PROFILE_COPY.cancel}
              variant="secondary"
              size="lg"
              onPress={requestClose}
              disabled={busy}
            />
          </>
        ) : (
          <Button label={PROFILE_COPY.close} variant="secondary" size="lg" onPress={requestClose} />
        )
      }
    >
      <SearchField value={query} onChangeText={setQuery} placeholder={PROFILE_COPY.searchCuisine} />
      {visibleRows.length === 0 ? (
        <Text style={styles.noResults}>{PROFILE_COPY.noCuisineResults}</Text>
      ) : (
        <View style={styles.list}>
          {visibleRows.map(({ cuisine, detail }) => (
            <SelectableRow
              key={cuisine.id}
              layout="row"
              title={cuisine.name}
              detail={detail || undefined}
              selected={chosen.includes(cuisine.id)}
              onPress={() => toggle(cuisine.id)}
              disabled={busy}
              leading={<CuisineFlag cuisineId={cuisine.id} />}
              // The sheet is `surface`: idle rows take the darker creme to stay visible.
              onSurface
              testID={`cuisine-${cuisine.id}`}
            />
          ))}
        </View>
      )}
    </ProfileSheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  noResults: { ...typography.body, color: colors.textSecondary, paddingVertical: spacing.sm },
});
