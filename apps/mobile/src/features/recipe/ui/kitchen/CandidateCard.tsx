import { type Ref, type RefObject, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  colors,
  fontWeight,
  radius,
  spacing,
  touchTarget,
  typography,
} from '../../../../shared/theme';
import { AllergenSeal, Button, DishThumb, Icon, POT_COPY, Pot } from '../../../../shared/ui';
import type { KitchenCandidate } from '../../domain';
import { KITCHEN_COPY } from './copy';
import { cardStyles } from './CookingCard';
import { DownloadBar } from './DownloadBar';

/** Outcome of the last "Cozinhar" tap on this card; the card itself never leaves the list. */
export type CookAttempt = 'downloading' | 'offline' | 'failed' | 'not-found';

export type FailedAttempt = Exclude<CookAttempt, 'downloading'>;

export const ATTEMPT_MESSAGE: Readonly<Record<FailedAttempt, string>> = {
  offline: KITCHEN_COPY.cookOffline,
  failed: KITCHEN_COPY.cookFailed,
  'not-found': KITCHEN_COPY.cookNotFound,
};

export interface CandidateCardProps {
  readonly candidate: KitchenCandidate;
  /** Only one primary CTA per screen (§1.6): the first candidate when nothing is cooking. */
  readonly primary: boolean;
  readonly attempt: CookAttempt | undefined;
  readonly onOpen: (dishId: string) => void;
  readonly onCook: (dishId: string) => void;
  readonly onSealPress: (candidate: KitchenCandidate, seal: RefObject<unknown>) => void;
  /** The card box, measured by the screen for the flight to "Em preparo". */
  readonly cardRef?: Ref<View>;
  /** True between download completion and flight landing so `onOpen` cannot race `flyToCooking`. */
  readonly launching?: boolean;
  /** Hidden while its copy flies, so the dish is never on screen twice. */
  readonly hidden?: boolean;
}

export function CandidateCard({
  candidate,
  primary,
  attempt,
  onOpen,
  onCook,
  onSealPress,
  cardRef,
  launching = false,
  hidden = false,
}: CandidateCardProps) {
  const seal = useRef<View>(null);
  const downloading = attempt === 'downloading';
  const openDisabled = downloading || launching || hidden;
  const failed = attempt !== undefined && !downloading ? attempt : null;
  const label = failed ? KITCHEN_COPY.retryCook : KITCHEN_COPY.cook;
  const meta = [
    candidate.name,
    candidate.cuisineName,
    KITCHEN_COPY.minutesA11y(candidate.prepTimeMinutes),
  ].filter(Boolean);

  return (
    <View
      ref={cardRef}
      collapsable={false}
      pointerEvents={hidden ? 'none' : 'auto'}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={hidden}
      style={[styles.card, hidden && styles.hidden]}
      testID={`candidate-card-${candidate.suggestionId}`}
    >
      <Pressable
        onPress={() => onOpen(candidate.dishId)}
        disabled={openDisabled}
        accessibilityRole="button"
        accessibilityLabel={KITCHEN_COPY.openRecipeA11y(meta.join(', '))}
        accessibilityState={{ disabled: openDisabled }}
        style={({ pressed }) => [styles.header, pressed && !openDisabled && styles.headerPressed]}
        testID={`candidate-open-${candidate.suggestionId}`}
      >
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <DishThumb image={candidate.photoUri ? { uri: candidate.photoUri } : undefined} />
        </View>
        <View style={styles.dish}>
          <Text style={styles.name}>{candidate.name}</Text>
          <View style={styles.meta}>
            {candidate.cuisineName ? (
              <>
                <Text style={styles.metaText}>{candidate.cuisineName}</Text>
                <Text style={styles.metaText}>·</Text>
              </>
            ) : null}
            <Icon name="clock" size={16} color={colors.textSecondary} />
            <Text style={styles.metaText}>{KITCHEN_COPY.minutes(candidate.prepTimeMinutes)}</Text>
          </View>
        </View>
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Icon name="chevron-right" size={20} color={colors.textSecondary} />
        </View>
      </Pressable>

      {/* Kept outside the header Pressable so seal and recipe taps stay independent (UX-09). */}
      <AllergenSeal
        state={candidate.allergenState}
        pressableRef={seal}
        onPress={() => onSealPress(candidate, seal)}
      />

      {failed ? (
        // The screen announces the message when it appears; the role keeps it findable later.
        <View
          accessible
          accessibilityRole="alert"
          accessibilityLabel={ATTEMPT_MESSAGE[failed]}
          style={styles.note}
          testID="cook-failure"
        >
          <Pot state="burnt" size="mini" />
          <View style={styles.noteText}>
            <Text style={styles.noteOverline}>{POT_COPY.burntOverline}</Text>
            <Text style={styles.noteMessage}>{ATTEMPT_MESSAGE[failed]}</Text>
          </View>
        </View>
      ) : null}

      <Button
        label={label}
        accessibilityLabel={
          downloading
            ? KITCHEN_COPY.downloadingA11y(candidate.name)
            : KITCHEN_COPY.withDish(label, candidate.name)
        }
        variant={primary ? 'primary' : 'secondary'}
        size="sm"
        loadingLabel={downloading ? KITCHEN_COPY.downloading : undefined}
        onPress={() => onCook(candidate.dishId)}
      />
      {downloading ? <DownloadBar /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ...cardStyles,
  hidden: { opacity: 0 },
  // Compensated margin/padding keeps the pressed highlight padded without shifting card alignment.
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + spacing.xs,
    minHeight: touchTarget.comfortable,
    margin: -spacing.xs,
    padding: spacing.xs,
    borderRadius: radius.sm,
  },
  headerPressed: { backgroundColor: colors.surfaceAlt },
  dish: { flex: 1, gap: spacing.xs },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  metaText: { ...typography.caption, ...fontWeight.semibold, color: colors.textSecondary },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  noteText: { flex: 1 },
  noteOverline: { ...typography.overline, letterSpacing: 1.5, color: colors.danger },
  noteMessage: { ...typography.caption, ...fontWeight.semibold, color: colors.textPrimary },
});
