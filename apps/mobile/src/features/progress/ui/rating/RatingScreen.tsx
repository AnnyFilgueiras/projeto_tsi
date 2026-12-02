import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  borderWidth,
  colors,
  fontWeight,
  radius,
  spacing,
  typography,
} from '../../../../shared/theme';
import {
  Button,
  FieldLabel,
  MOTION_FEEDBACK_MS,
  POT_COPY,
  Pill,
  Pot,
  TextArea,
  Topbar,
  focusAccessibility,
  useReducedMotion,
} from '../../../../shared/ui';
import type { RatingContext } from '../../domain/rating-context';
import {
  MAX_RATING_TEXT_LENGTH,
  type RegisterRatingInput,
  type RegisterRatingResult,
} from '../../domain/register-rating';
import { ratingCaption } from './rating-caption';
import { StarRatingInput } from './StarRatingInput';

/**
 * Route params of the Celebration (#84): ids as comma-separated lists, `repeat` as '1' | '0'.
 * A type alias, not an interface, so it fits expo-router's string-indexed params.
 */
export type CelebrationParams = {
  readonly dishId: string;
  readonly ratingId: string;
  readonly evolutions: string;
  readonly badges: string;
  readonly repeat: '1' | '0';
};

export interface RatingScreenProps {
  readonly dishId: string;
  readonly loadContext: () => Promise<RatingContext>;
  readonly registerRating: (input: RegisterRatingInput) => Promise<RegisterRatingResult>;
  readonly onSaved: (params: CelebrationParams) => void;
  /** Drops the draft: it only lives in this screen's state. */
  readonly onClose: () => void;
}

type Status = 'editing' | 'sending' | 'offline' | 'error';

/** Character counters only appear (and announce) when within 100 chars of the limit (UX-02E). */
export const COUNTER_THRESHOLD = MAX_RATING_TEXT_LENGTH - 100;

/**
 * Full-screen Rating modal (UX-02E, US12). Only the score is required; the optional texts and the
 * score stay on screen through every failure, so nothing typed is ever lost.
 */
export function RatingScreen({
  dishId,
  loadContext,
  registerRating,
  onSaved,
  onClose,
}: RatingScreenProps) {
  const [context, setContext] = useState<RatingContext | null>(null);
  const [stars, setStars] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [changes, setChanges] = useState('');
  const [status, setStatus] = useState<Status>('editing');
  // opId (and plan item) of the last attempt that may have reached the server; cleared when the
  // draft changes.
  const retry = useRef<{ opId: string; itemId: string | null } | undefined>(undefined);
  const mounted = useRef(true);
  const titleRef = useRef<Text>(null);
  const saveButtonRef = useRef<View>(null);
  const reduced = useReducedMotion();
  const errorPop = useRef(new Animated.Value(1)).current;

  useEffect(() => focusAccessibility(titleRef), []);

  useEffect(() => {
    mounted.current = true;
    loadContext()
      .then((loaded) => {
        if (mounted.current) setContext(loaded);
      })
      // Without the context the form still works: generic title and no repeat note.
      .catch(() => undefined);
    return () => {
      mounted.current = false;
    };
  }, [loadContext]);

  const hasError = status === 'offline' || status === 'error';

  useEffect(() => {
    if (!hasError) return;
    if (!reduced) {
      errorPop.setValue(0);
      Animated.timing(errorPop, {
        toValue: 1,
        duration: MOTION_FEEDBACK_MS,
        useNativeDriver: true,
      }).start();
    } else {
      errorPop.setValue(1);
    }
    // TalkBack reads the alert and moves focus to "Tentar novamente" (08-receita.html A11Y).
    return focusAccessibility(saveButtonRef);
  }, [hasError, reduced, errorPop]);

  const sending = status === 'sending';

  function edit<T>(current: T, setter: (value: T) => void) {
    return (value: T) => {
      // Re-selecting the same value is not an edit: dropping the opId then could rate twice (RN06).
      if (sending || value === current) return;
      setter(value);
      // A changed draft is a different rating: it must not reuse the failed attempt's opId.
      retry.current = undefined;
      setStatus('editing');
    };
  }

  async function save() {
    if (stars === null || sending) return;
    setStatus('sending');
    let result: RegisterRatingResult;
    try {
      result = await registerRating({
        dishId,
        stars,
        comment,
        changes,
        ...retry.current,
      });
    } catch {
      // e.g. an expired session: same short message, the draft stays.
      if (mounted.current) setStatus('error');
      return;
    }
    if (!mounted.current) return;

    if (result.status === 'saved') {
      onSaved({
        dishId,
        ratingId: result.ratingId,
        evolutions: (result.unlocks.evolutions ?? []).join(','),
        badges: (result.unlocks.badgeAwards ?? []).join(','),
        repeat: result.isRepeat ? '1' : '0',
      });
      return;
    }
    if (result.status === 'offline') {
      retry.current = { opId: result.opId, itemId: result.itemId };
      setStatus('offline');
      return;
    }
    setStatus('error');
  }

  const caption = ratingCaption(stars);
  const previousCount = context?.previousCount ?? 0;
  const showCommentCounter = comment.length >= COUNTER_THRESHOLD;
  const showChangesCounter = changes.length >= COUNTER_THRESHOLD;
  const hasChanges = changes.trim().length > 0;
  const errorMessage =
    status === 'offline'
      ? 'Sem conexão. Sua avaliação continua aqui.'
      : 'Não deu para salvar. Sua avaliação continua aqui.';

  return (
    <SafeAreaView style={styles.screen}>
      <Topbar
        title="Avaliar prato"
        leading="close"
        titleRef={titleRef}
        onLeadingPress={() => {
          if (!sending) onClose();
        }}
      />
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.dishHeader}>
            <Text style={styles.kicker}>PRATO CONCLUÍDO</Text>
            {context?.dishName ? <Text style={styles.dishTitle}>{context.dishName}</Text> : null}
          </View>

          {previousCount > 0 ? (
            <View style={styles.repeatCard}>
              <Pot state="idle" size="mini" />
              <Text style={styles.repeatText}>
                {`Você já preparou este prato ${previousCount} ${
                  previousCount === 1 ? 'vez' : 'vezes'
                }. Este será um novo registro.`}
              </Text>
            </View>
          ) : null}

          <View style={styles.section}>
            <FieldLabel label="Sua nota" hint="obrigatória" />
            <StarRatingInput value={stars} onChange={edit(stars, setStars)} disabled={sending} />
            <Text style={styles.caption} accessibilityLiveRegion="polite">
              {caption ?? ''}
            </Text>
          </View>

          <View style={styles.section}>
            <FieldLabel label="Relato pessoal" hint="opcional" />
            <TextArea
              value={comment}
              onChangeText={edit(comment, setComment)}
              placeholder="Como foi?"
              accessibilityLabel="Relato pessoal"
              maxLength={MAX_RATING_TEXT_LENGTH}
              editable={!sending}
            />
            {showCommentCounter ? (
              <Text
                style={styles.counter}
                accessibilityLiveRegion="polite"
                accessibilityLabel={`${comment.length} de ${MAX_RATING_TEXT_LENGTH} caracteres`}
              >
                {`${comment.length}/${MAX_RATING_TEXT_LENGTH}`}
              </Text>
            ) : null}
          </View>

          <View style={styles.section}>
            <FieldLabel label="Alterações que eu fiz" hint="opcional" />
            <TextArea
              value={changes}
              onChangeText={edit(changes, setChanges)}
              placeholder="Ex.: troquei o tomilho por ervas de Provence"
              accessibilityLabel="Alterações que eu fiz"
              maxLength={MAX_RATING_TEXT_LENGTH}
              editable={!sending}
            />
            {/* Same rule as the server: only non-blank changes count as an adaptation (RN03h). */}
            {hasChanges || showChangesCounter ? (
              <View style={styles.changesMeta}>
                {hasChanges ? (
                  <Pill type="unlock" label="Conta para Toque Pessoal" icon="sparkle" />
                ) : null}
                {showChangesCounter ? (
                  <Text
                    style={styles.counter}
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={`${changes.length} de ${MAX_RATING_TEXT_LENGTH} caracteres`}
                  >
                    {`${changes.length}/${MAX_RATING_TEXT_LENGTH}`}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          {hasError ? (
            <Animated.View
              accessible
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              accessibilityLabel={errorMessage}
              testID="rating-error-note"
              style={[
                styles.errorNote,
                {
                  opacity: errorPop,
                  transform: [
                    {
                      translateY: errorPop.interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Pot state="burnt" size="mini" />
              <View style={styles.errorText}>
                <Text style={styles.errorOverline}>{POT_COPY.burntOverline}</Text>
                <Text style={styles.errorMessage}>{errorMessage}</Text>
              </View>
            </Animated.View>
          ) : null}
          <Button
            buttonRef={saveButtonRef}
            label={hasError ? 'Tentar novamente' : 'Salvar avaliação'}
            onPress={save}
            size="lg"
            disabled={stars === null}
            loadingLabel={sending ? 'Salvando…' : undefined}
          />
          {stars === null ? (
            <Text style={styles.saveHint}>Escolha uma nota para salvar</Text>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
  content: { gap: spacing.md, paddingHorizontal: spacing.md, paddingBottom: spacing.lg },
  dishHeader: { gap: spacing.xxs, paddingTop: spacing.xs },
  kicker: { ...typography.overline, color: colors.primary, letterSpacing: 1.5 },
  dishTitle: { ...typography.dishTitle, color: colors.textPrimary },
  repeatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + spacing.xs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  repeatText: { ...typography.caption, color: colors.textSecondary, flex: 1 },
  section: { gap: spacing.sm },
  caption: {
    ...typography.body,
    ...fontWeight.bold,
    minHeight: spacing.lg,
    color: colors.primary,
    textAlign: 'center',
  },
  changesMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  counter: {
    ...typography.caption,
    color: colors.textSecondary,
    alignSelf: 'flex-end',
    marginLeft: 'auto',
  },
  saveHint: { ...typography.caption, color: colors.textSecondary, textAlign: 'center' },
  errorNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + spacing.xxs,
    borderRadius: radius.md,
    borderWidth: borderWidth.divider,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  errorText: { flex: 1, gap: spacing.xxs },
  errorOverline: { ...typography.overline, color: colors.danger, letterSpacing: 1.5 },
  errorMessage: { ...typography.caption, ...fontWeight.semibold, color: colors.textPrimary },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: borderWidth.divider,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
});
