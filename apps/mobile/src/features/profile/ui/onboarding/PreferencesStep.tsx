import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { foldForSearch } from '../../../../shared/format';
import { colors, spacing, typography } from '../../../../shared/theme';
import {
  Button,
  CuisineFlag,
  POT_MOTION,
  Pot,
  SearchField,
  SelectableRow,
  Skeleton,
  announce,
  useAnnounceOnChange,
  cuisineOrigin,
  regionLabel,
  usePotFlow,
} from '../../../../shared/ui';
import type { CuisineOption } from '../../domain/save-culinary-preferences';
import { ONBOARDING_COPY, summarize } from './copy';
import { useFlagFlights } from './FlagFlight';
import { PotStrip } from './OnboardingFooter';
import { StepFrame } from './StepFrame';
import type { StepError } from './step-error';

export interface PreferencesStepProps {
  /** `null` while the local catalog is being read. */
  readonly cuisines: readonly CuisineOption[] | null;
  readonly chosen: readonly string[];
  readonly busy: boolean;
  readonly error: StepError | null;
  readonly onToggle: (cuisineId: string) => void;
  readonly onConfirm: () => void;
  /** Leaves without saving: an empty choice is the same as skipping (RN10). */
  readonly onSkip: () => void;
  readonly onBack: () => void;
}

const COPY = ONBOARDING_COPY.cuisines;
const SKELETON_ROWS = 7;
const ROW_HEIGHT = 60;

interface Row {
  readonly cuisine: CuisineOption;
  /** "Japão, Ásia", or only the region when the country is unknown. */
  readonly detail: string;
}

/**
 * Step 3 (UX-02 prototype 03): one cuisine per row with its flag, country and region, a search
 * over all three, and a single footer action: "Ver todas as sugestões" (= skip, RN10) while the
 * pot is empty and "Ver sugestões" with the count afterwards. A marked flag flies into the pot.
 */
export function PreferencesStep(props: PreferencesStepProps) {
  const { cuisines, chosen, busy, error } = props;
  const loading = cuisines === null;
  const noCatalog = cuisines !== null && cuisines.length === 0;
  const [query, setQuery] = useState('');
  const pot = usePotFlow(busy ? 'busy' : (error ?? 'idle'), { size: 'mini' });
  const saving = busy || pot.state === 'swap';
  const failed = !saving && error !== null;

  const potRef = useRef<View>(null);
  const flagRefs = useRef(new Map<string, View>());
  const [gulps, setGulps] = useState(0);
  const [gulping, setGulping] = useState(false);
  const flights = useFlagFlights(potRef, () => {
    setGulps((n) => n + 1);
    setGulping(true);
  });

  useEffect(() => {
    if (!gulping) return;
    const timer = setTimeout(() => setGulping(false), POT_MOTION.gulpMs);
    return () => clearTimeout(timer);
  }, [gulping, gulps]);

  useEffect(() => {
    if (loading) announce(COPY.loading);
  }, [loading]);

  const rows = useMemo<readonly Row[]>(
    () =>
      (cuisines ?? []).map((cuisine) => {
        const { country } = cuisineOrigin(cuisine.id);
        const region = regionLabel(cuisine.continents);
        return { cuisine, detail: [country, region].filter(Boolean).join(', ') };
      }),
    [cuisines],
  );

  const visible = useMemo(() => {
    const term = foldForSearch(query.trim());
    if (!term) return rows;
    return rows.filter(
      ({ cuisine, detail }) =>
        chosen.includes(cuisine.id) || foldForSearch(`${cuisine.name} ${detail}`).includes(term),
    );
  }, [rows, query, chosen]);

  function toggle(id: string) {
    if (chosen.includes(id)) flights.cancel(id);
    else flights.launch(id, flagRefs.current.get(id));
    props.onToggle(id);
  }

  function confirm() {
    if (error) pot.retry();
    props.onConfirm();
  }

  const potState = pot.state === 'idle' && gulping ? 'gulp' : pot.state;
  const names = chosen.flatMap((id) => cuisines?.find((c) => c.id === id)?.name ?? []);
  const summary = strip({ loading, saving, error, count: chosen.length, names });
  useAnnounceOnChange(noCatalog ? COPY.noCatalog : (summary.announcement ?? summary.body));

  return (
    <StepFrame
      step={3}
      title={COPY.title}
      onBack={props.onBack}
      locked={saving}
      overlay={flights.overlay}
      footer={
        noCatalog ? (
          <Button label={COPY.continue} size="lg" onPress={props.onSkip} />
        ) : (
          <>
            <PotStrip pot={potState} potKey={gulps} potRef={potRef} {...summary} />
            {chosen.length === 0 && !loading ? (
              <Button label={COPY.all} variant="secondary" size="lg" onPress={props.onSkip} />
            ) : (
              <Button
                label={failed ? ONBOARDING_COPY.retry : COPY.confirm}
                variant={failed ? 'dangerFilled' : 'primary'}
                size="lg"
                onPress={confirm}
                disabled={loading}
                loadingLabel={saving ? ONBOARDING_COPY.saving : undefined}
                count={failed || loading ? undefined : chosen.length}
                accessibilityLabel={
                  failed || loading || saving ? undefined : COPY.confirmLabel(chosen.length)
                }
              />
            )}
          </>
        )
      }
    >
      {loading ? (
        <View
          style={styles.list}
          accessible
          accessibilityLabel={COPY.loading}
          accessibilityState={{ busy: true }}
        >
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <Skeleton key={i} height={ROW_HEIGHT} radius="md" />
          ))}
        </View>
      ) : noCatalog ? (
        <View style={styles.empty}>
          <Pot state="idle" size="hero" />
          <Text style={styles.emptyText}>{COPY.noCatalog}</Text>
        </View>
      ) : (
        <>
          <SearchField value={query} onChangeText={setQuery} placeholder={COPY.search} />
          {visible.length === 0 ? (
            <Text style={styles.noResults}>{COPY.noResults}</Text>
          ) : (
            <View style={styles.list}>
              {visible.map(({ cuisine, detail }) => (
                <SelectableRow
                  key={cuisine.id}
                  layout="row"
                  title={cuisine.name}
                  detail={detail || undefined}
                  selected={chosen.includes(cuisine.id)}
                  onPress={() => toggle(cuisine.id)}
                  disabled={saving}
                  leading={
                    <View
                      collapsable={false}
                      ref={(node) => {
                        if (node) flagRefs.current.set(cuisine.id, node);
                        else flagRefs.current.delete(cuisine.id);
                      }}
                    >
                      <CuisineFlag cuisineId={cuisine.id} />
                    </View>
                  }
                />
              ))}
            </View>
          )}
        </>
      )}
    </StepFrame>
  );
}

interface StripInput {
  readonly loading: boolean;
  readonly saving: boolean;
  readonly error: StepError | null;
  readonly count: number;
  readonly names: readonly string[];
}

function strip({ loading, saving, error, count, names }: StripInput) {
  // The list already announces "Carregando culinárias"; the strip only explains the idle button.
  if (loading) return { head: COPY.loadingHead, body: COPY.loadingBody, announcement: '' };
  if (saving)
    return { head: COPY.savingHead, body: COPY.count(count), announcement: COPY.announceSaving };
  if (error) return { head: ONBOARDING_COPY.burnt, body: COPY.errors[error], alert: true };
  if (count === 0) return { head: COPY.emptyHead, body: COPY.emptyBody };
  return { head: COPY.inHead, body: summarize(names), announcement: COPY.count(count) };
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },
  noResults: { ...typography.body, color: colors.textSecondary, paddingVertical: spacing.sm },
});
