import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import type {
  ActionOutcome,
  LoadOutcome,
  RoundSnapshot,
  SuggestionCardData,
  SuggestionRound,
} from '../../src/features/suggestions/domain/suggestion-round';
import {
  APPROVED_PILL_MS,
  DISCARDED_PILL_MS,
  DiscoverScreen,
  PEEK_DELAY_MS,
  type DiscoverScreenProps,
} from '../../src/features/suggestions/ui/DiscoverScreen';
import { colors } from '../../src/shared/theme';
import { SCOPE_BANNER_TEXT } from '../../src/shared/ui/allergen/copy';

const BRAZIL = '10000000-0000-4000-8000-000000000007';

function card(n: number, overrides: Partial<SuggestionCardData> = {}): SuggestionCardData {
  return {
    suggestionId: `s-${n}`,
    dishId: `d-${n}`,
    name: `Prato ${n}`,
    cuisineId: BRAZIL,
    cuisineName: 'Brasileira',
    prepTimeMinutes: 40,
    difficulty: 'medium',
    allergenState: 'verified',
    photoHash: null,
    hint: null,
    ...overrides,
  };
}

/**
 * In-memory round double with the domain's undo window: `discard` hides the card and keeps it
 * pending, `commitDiscard` sends it (outcome scripted), `undoDiscard` puts it back.
 */
function fakeRound(
  initial: readonly SuggestionCardData[],
  options: {
    load?: () => LoadOutcome['status'];
    approve?: () => ActionOutcome;
    commit?: () => ActionOutcome;
    hasRestrictions?: boolean;
  } = {},
) {
  const total = initial.length;
  let cards = [...initial];
  let pending: { card: SuggestionCardData; index: number } | null = null;
  const sent: string[] = [];
  const snapshot = (): RoundSnapshot => ({
    cards,
    position: total - cards.length + 1,
    total,
    hasRestrictions: options.hasRestrictions ?? false,
  });
  const commitDiscard = jest.fn(async (): Promise<ActionOutcome> => {
    if (!pending) return 'done';
    const staged = pending;
    pending = null;
    const outcome = options.commit?.() ?? 'done';
    if (outcome === 'done') sent.push(staged.card.suggestionId);
    else cards = [staged.card, ...cards];
    return outcome;
  });
  const round: SuggestionRound = {
    async loadSuggestions() {
      const status = options.load?.() ?? 'ready';
      return status === 'ready' ? { status, ...snapshot() } : ({ status } as LoadOutcome);
    },
    approveSuggestion: jest.fn(async (id: string) => {
      const previous = await commitDiscard();
      if (previous !== 'done') return previous;
      const outcome = options.approve?.() ?? 'done';
      if (outcome === 'done') cards = cards.filter((c) => c.suggestionId !== id);
      return outcome;
    }),
    discardSuggestion: jest.fn(async (id: string) => {
      const previous = await commitDiscard();
      if (previous !== 'done') return previous;
      const index = cards.findIndex((c) => c.suggestionId === id);
      pending = { card: cards[index]!, index };
      cards = cards.filter((c) => c.suggestionId !== id);
      return 'done' as const;
    }),
    hasPendingDiscard: () => pending !== null,
    undoDiscard: jest.fn(() => {
      if (!pending) return false;
      cards.splice(pending.index, 0, pending.card);
      cards = [...cards];
      pending = null;
      return true;
    }),
    commitDiscard,
    snapshot,
    photoUri: async () => null,
    invalidate: () => undefined,
    version: () => 0,
  };
  return { round, sent, commitDiscard };
}

function renderScreen(round: SuggestionRound, props: Partial<DiscoverScreenProps> = {}) {
  const handlers = {
    onOpenRecipe: jest.fn(),
    onGoToKitchen: jest.fn(),
    onGoToProfile: jest.fn(),
  };
  const view = render(<DiscoverScreen round={round} {...handlers} {...props} />);
  const rerender = (next: Partial<DiscoverScreenProps>) =>
    view.rerender(<DiscoverScreen round={round} {...handlers} {...props} {...next} />);
  return { ...handlers, rerender };
}

const SENTENCE_1 = 'Prato 1, Brasileira, 40 minutos, média, Alérgenos: verificado';

function screenReader(enabled: boolean) {
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(enabled);
}

// Called directly: RNTL skips events on a view whose responder (the card's PanResponder) declines
// touches, but TalkBack actions never go through the touch responder.
function a11yAction(element: ReturnType<typeof screen.getByTestId>, actionName: string) {
  act(() => element.props.onAccessibilityAction({ nativeEvent: { actionName } }));
}

beforeEach(() => {
  // The card animations are covered by the reduced-motion path: decisions apply at once.
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('DiscoverScreen (UX-02B, #138)', () => {
  describe('round', () => {
    it('reads the card as one sentence, with the decisions as its actions (1.3.1, 2.5.7)', async () => {
      renderScreen(fakeRound([card(1), card(2)]).round);

      const shown = await screen.findByTestId('suggestion-card-s-1');
      expect(shown.props.accessible).toBe(true);
      expect(shown.props.accessibilityLabel).toBe(SENTENCE_1);
      expect(shown.props.accessibilityActions.map((a: { label: string }) => a.label)).toEqual([
        'Quero cozinhar',
        'Descartar',
        'Ver receita',
      ]);
      expect(screen.queryByTestId('suggestion-card-s-2')).toBeNull();
    });

    it('ends the sentence with the hint, as the prototype reads it', async () => {
      renderScreen(fakeRound([card(1, { hint: { kind: 'evolution' } })]).round);

      expect((await screen.findByTestId('suggestion-card-s-1')).props.accessibilityLabel).toBe(
        `${SENTENCE_1}, abre uma evolução misteriosa`,
      );
    });

    it('shows seal text below the photo, time, difficulty and cuisine on the card', async () => {
      renderScreen(fakeRound([card(1, { allergenState: 'source_declared' })]).round);

      const shown = await screen.findByTestId('suggestion-card-s-1');
      expect(within(shown).getByText('Declarado pela fonte')).toBeTruthy();
      expect(within(shown).getByText('40 min')).toBeTruthy();
      expect(within(shown).getByText('Média')).toBeTruthy();
      expect(within(shown).getByText('Brasileira')).toBeTruthy();
      const photo = within(shown).getByTestId('suggestion-photo');
      expect(within(photo).queryByTestId('allergen-seal-source_declared')).toBeNull();
    });

    it('shows "Sugestão 1 de 3" and a bar of one segment per card', async () => {
      renderScreen(fakeRound([card(1), card(2), card(3)]).round);

      const position = await screen.findByText('1 de 3');
      expect(position.props.accessibilityLabel).toBe('Sugestão 1 de 3');
      expect(
        screen.getAllByTestId('round-segment-current', { includeHiddenElements: true }),
      ).toHaveLength(1);
      expect(
        screen.getAllByTestId('round-segment-next', { includeHiddenElements: true }),
      ).toHaveLength(2);
      expect(screen.getByText('RODADA DE HOJE')).toBeTruthy();
    });

    it('shows the RN16 banner only when the user has restrictions', async () => {
      renderScreen(fakeRound([card(1)], { hasRestrictions: true }).round);

      expect(await screen.findByText(SCOPE_BANNER_TEXT)).toBeTruthy();
    });

    it('hides the RN16 banner without restrictions', async () => {
      renderScreen(fakeRound([card(1)]).round);

      await screen.findByTestId('suggestion-card-s-1');
      expect(screen.queryByText(SCOPE_BANNER_TEXT)).toBeNull();
    });

    it('opens the recipe from the photo, the name and the reader action', async () => {
      const { onOpenRecipe } = renderScreen(fakeRound([card(1)]).round);

      fireEvent.press(await screen.findByTestId('suggestion-photo'));
      fireEvent.press(screen.getByText('Prato 1'));
      a11yAction(screen.getByTestId('suggestion-card-s-1'), 'activate');

      expect(onOpenRecipe.mock.calls).toEqual([['d-1'], ['d-1'], ['d-1']]);
    });
  });

  describe('curiosity hint (1.4.13)', () => {
    it('is a button with the full label; the bubble opens on tap and stays', async () => {
      jest.useFakeTimers();
      renderScreen(
        fakeRound([card(1, { hint: { kind: 'first-cuisine', cuisineName: 'Brasileira' } })]).round,
      );

      const badge = await screen.findByRole('button', { name: 'Primeira receita Brasileira' });
      expect(
        screen.queryByTestId('curiosity-hint-bubble', { includeHiddenElements: true }),
      ).toBeNull();
      fireEvent.press(badge);
      act(() => jest.advanceTimersByTime(10_000));

      expect(
        screen.getByTestId('curiosity-hint-bubble', { includeHiddenElements: true }),
      ).toBeTruthy();
    });

    it('closes the bubble on any touch outside it', async () => {
      renderScreen(fakeRound([card(1, { hint: { kind: 'evolution' } })]).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Abre uma evolução misteriosa' }));
      const hidden = { includeHiddenElements: true };
      expect(screen.getByTestId('curiosity-hint-bubble', hidden)).toBeTruthy();

      act(() => {
        screen.getByTestId('discover-screen').props.onStartShouldSetResponderCapture();
      });

      expect(screen.queryByTestId('curiosity-hint-bubble', hidden)).toBeNull();
    });
  });

  describe('decisions', () => {
    it('approves from the reader action, without dragging, and announces it', async () => {
      const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const { round } = fakeRound([card(1), card(2)]);
      renderScreen(round);

      a11yAction(await screen.findByTestId('suggestion-card-s-1'), 'approve');

      expect(await screen.findByTestId('suggestion-card-s-2')).toBeTruthy();
      expect(round.approveSuggestion).toHaveBeenCalledWith('s-1');
      expect(speak).toHaveBeenCalledWith('Foi para Candidatas');
    });

    it('discards from the reader action and announces it', async () => {
      const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      renderScreen(fakeRound([card(1), card(2)]).round);

      a11yAction(await screen.findByTestId('suggestion-card-s-1'), 'discard');

      expect(await screen.findByTestId('suggestion-card-s-2')).toBeTruthy();
      expect(screen.getByText('2 de 2')).toBeTruthy();
      expect(speak).toHaveBeenCalledWith('Descartada');
    });

    it('"Foi para Candidatas · Ver" opens the Kitchen and leaves after 3 s', async () => {
      jest.useFakeTimers();
      const { onGoToKitchen } = renderScreen(fakeRound([card(1), card(2), card(3)]).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Quero cozinhar' }));
      expect(await screen.findByText('Foi para Candidatas')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Ver' }));
      expect(onGoToKitchen).toHaveBeenCalled();

      fireEvent.press(screen.getByRole('button', { name: 'Quero cozinhar' }));
      expect(await screen.findByText('Foi para Candidatas')).toBeTruthy();
      act(() => jest.advanceTimersByTime(APPROVED_PILL_MS));
      expect(screen.queryByText('Foi para Candidatas')).toBeNull();
    });

    it('"Desfazer" puts the discarded card back in the same position, never sent', async () => {
      const { round, sent } = fakeRound([card(1), card(2), card(3)]);
      renderScreen(round);

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByText('2 de 3')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));

      expect(await screen.findByTestId('suggestion-card-s-1')).toBeTruthy();
      expect(screen.getByText('1 de 3')).toBeTruthy();
      expect(screen.queryByText('Descartada')).toBeNull();
      expect(sent).toEqual([]);
    });

    it('sends the discard once the 3.5 s undo window closes', async () => {
      jest.useFakeTimers();
      const { round, sent } = fakeRound([card(1), card(2)]);
      renderScreen(round);

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByText('Descartada')).toBeTruthy();
      expect(sent).toEqual([]);
      await act(async () => {
        jest.advanceTimersByTime(DISCARDED_PILL_MS);
      });

      expect(screen.queryByText('Descartada')).toBeNull();
      expect(sent).toEqual(['s-1']);
    });

    it('a discard that cannot be sent brings the card back with the dark notice', async () => {
      jest.useFakeTimers();
      renderScreen(fakeRound([card(1), card(2)], { commit: () => 'offline' }).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByTestId('suggestion-card-s-2')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(DISCARDED_PILL_MS);
      });

      expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
      expect(screen.getByTestId('suggestion-card-s-1')).toBeTruthy();
    });

    it('leaving the tab closes the undo window and sends the discard', async () => {
      const { round, sent } = fakeRound([card(1), card(2)]);
      const { rerender } = renderScreen(round);

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByText('Descartada')).toBeTruthy();
      rerender({ focused: false });

      await waitFor(() => expect(sent).toEqual(['s-1']));
      expect(screen.queryByText('Descartada')).toBeNull();
    });

    it('a failed send after leaving the tab restores the card without speaking', async () => {
      const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const { round } = fakeRound([card(1), card(2)], { commit: () => 'offline' });
      const { rerender } = renderScreen(round);

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByText('Descartada')).toBeTruthy();
      speak.mockClear();
      rerender({ focused: false });

      expect(await screen.findByTestId('suggestion-card-s-1')).toBeTruthy();
      expect(speak).not.toHaveBeenCalled();
      expect(screen.queryByText('Sem conexão. Tente de novo.')).toBeNull();
    });

    it('closing the screen sends a pending discard', async () => {
      const { round, sent } = fakeRound([card(1), card(2)]);
      const view = render(
        <DiscoverScreen
          round={round}
          onOpenRecipe={jest.fn()}
          onGoToKitchen={jest.fn()}
          onGoToProfile={jest.fn()}
        />,
      );

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));
      expect(await screen.findByText('Descartada')).toBeTruthy();
      view.unmount();

      await waitFor(() => expect(sent).toEqual(['s-1']));
    });

    it('a discard that was already sent shows "Descartada" without "Desfazer"', async () => {
      const { round } = fakeRound([card(1), card(2)]);
      renderScreen({ ...round, hasPendingDiscard: () => false });

      fireEvent.press(await screen.findByRole('button', { name: 'Descartar sugestão' }));

      expect(await screen.findByText('Descartada')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
    });

    it('approve offline keeps the card and shows the dark notice', async () => {
      renderScreen(fakeRound([card(1), card(2)], { approve: () => 'offline' }).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Quero cozinhar' }));

      expect(await screen.findByText('Sem conexão. Tente de novo.')).toBeTruthy();
      expect(screen.getByTestId('suggestion-card-s-1')).toBeTruthy();
    });

    it('with motion on, the card flies out before the next one shows', async () => {
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
      renderScreen(fakeRound([card(1), card(2)]).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Quero cozinhar' }));

      expect(await screen.findByTestId('suggestion-card-s-2')).toBeTruthy();
    });

    it('ignores a second tap while the first decision is still in flight', async () => {
      const { round } = fakeRound([card(1), card(2), card(3)]);
      renderScreen(round);

      const button = await screen.findByRole('button', { name: 'Quero cozinhar' });
      fireEvent.press(button);
      fireEvent.press(button);

      expect(await screen.findByTestId('suggestion-card-s-2')).toBeTruthy();
      expect(round.approveSuggestion).toHaveBeenCalledTimes(1);
    });
  });

  describe('with a screen reader on (2.2.1)', () => {
    it('keeps "Foi para Candidatas" until the next action', async () => {
      jest.useFakeTimers();
      screenReader(true);
      renderScreen(fakeRound([card(1), card(2), card(3)]).round);
      await act(async () => {
        await Promise.resolve();
      });

      a11yAction(await screen.findByTestId('suggestion-card-s-1'), 'approve');
      expect(await screen.findByText('Foi para Candidatas')).toBeTruthy();
      act(() => jest.advanceTimersByTime(APPROVED_PILL_MS * 10));
      expect(screen.getByText('Foi para Candidatas')).toBeTruthy();

      a11yAction(screen.getByTestId('suggestion-card-s-2'), 'discard');
      expect(await screen.findByText('Descartada')).toBeTruthy();
      expect(screen.queryByText('Foi para Candidatas')).toBeNull();
    });

    it('keeps "Desfazer" available until the next action', async () => {
      jest.useFakeTimers();
      screenReader(true);
      const { round, sent } = fakeRound([card(1), card(2)]);
      renderScreen(round);
      await act(async () => {
        await Promise.resolve();
      });

      a11yAction(await screen.findByTestId('suggestion-card-s-1'), 'discard');
      expect(await screen.findByText('Descartada')).toBeTruthy();
      act(() => jest.advanceTimersByTime(DISCARDED_PILL_MS * 10));

      expect(sent).toEqual([]);
      fireEvent.press(screen.getByRole('button', { name: 'Desfazer' }));
      expect(await screen.findByTestId('suggestion-card-s-1')).toBeTruthy();
    });
  });

  describe('screen states', () => {
    it('shows the skeleton with the decision buttons in place, disabled', async () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { round } = fakeRound([card(1)]);
      renderScreen({
        ...round,
        loadSuggestions: async () => {
          await gate;
          return round.loadSuggestions();
        },
      });

      expect(screen.getByTestId('discover-skeleton')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Quero cozinhar' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Descartar sugestão' })).toBeDisabled();
      await act(async () => release());
      expect(await screen.findByTestId('suggestion-card-s-1')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Quero cozinhar' })).toBeEnabled();
    });

    it('a reload after a Profile change hides the old card until the new round arrives', async () => {
      let release: () => void = () => undefined;
      const { round } = fakeRound([card(1)]);
      let gated = false;
      const slow: SuggestionRound = {
        ...round,
        loadSuggestions: async () => {
          if (gated) await new Promise<void>((resolve) => (release = resolve));
          return round.loadSuggestions();
        },
      };
      const { rerender } = renderScreen(slow);
      await screen.findByTestId('suggestion-card-s-1');

      gated = true;
      rerender({ refreshKey: 1 });

      expect(await screen.findByTestId('discover-skeleton')).toBeTruthy();
      expect(screen.queryByTestId('suggestion-card-s-1')).toBeNull();
      expect(screen.getByRole('button', { name: 'Quero cozinhar' })).toBeDisabled();
      await act(async () => release());
      expect(await screen.findByTestId('suggestion-card-s-1')).toBeTruthy();
    });

    it('ends the round with the pot, Kitchen and Profile exits, and announces it', async () => {
      const speak = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const handlers = renderScreen(fakeRound([card(1)]).round);

      fireEvent.press(await screen.findByRole('button', { name: 'Quero cozinhar' }));

      expect(await screen.findByText('Rodada concluída')).toBeTruthy();
      expect(screen.getByText('TUDO PROVADO')).toBeTruthy();
      expect(screen.getByText('1 de 1')).toBeTruthy();
      expect(
        screen.getAllByTestId('round-segment-done', { includeHiddenElements: true }),
      ).toHaveLength(1);
      expect(speak).toHaveBeenCalledWith('Rodada concluída');
      fireEvent.press(screen.getByRole('button', { name: 'Ir para a Cozinha' }));
      fireEvent.press(screen.getByRole('link', { name: 'Ajustar perfil' }));
      expect(handlers.onGoToKitchen).toHaveBeenCalled();
      expect(handlers.onGoToProfile).toHaveBeenCalled();
    });

    it('shows the burnt pot offline, with a direct title, and retries the load', async () => {
      let online = false;
      renderScreen(fakeRound([card(1)], { load: () => (online ? 'ready' : 'offline') }).round);

      expect(await screen.findByText('Sem conexão com a internet')).toBeTruthy();
      expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
      online = true;
      fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

      await waitFor(() => expect(screen.getByTestId('suggestion-card-s-1')).toBeTruthy());
    });

    it('shows the failure state when the round cannot be read, instead of loading forever', async () => {
      const { round } = fakeRound([card(1)]);
      renderScreen({
        ...round,
        loadSuggestions: async () => {
          throw new Error('local read failed');
        },
      });

      expect(await screen.findByText('Não deu para buscar sugestões')).toBeTruthy();
      expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
    });

    it('puts the screen reader on the "Descobrir" header when the tab opens', async () => {
      jest.useFakeTimers();
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => {});
      renderScreen(fakeRound([card(1)]).round);
      await act(async () => {
        await Promise.resolve();
      });
      act(() => jest.runOnlyPendingTimers());

      expect(screen.getByRole('header', { name: 'Descobrir' })).toBeTruthy();
      expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    });
  });

  describe('swipe peek and open-recipe signifier (UX-07, #192)', () => {
    it('shows the "Ver receita" pill on the photo (hidden from screen readers) and opens the recipe', async () => {
      const { onOpenRecipe } = renderScreen(fakeRound([card(1)]).round);

      const pill = await screen.findByTestId('suggestion-open-pill', {
        includeHiddenElements: true,
      });
      expect(pill.props.pointerEvents).toBe('none');
      expect(pill.props.accessibilityElementsHidden).toBe(true);
      expect(pill.props.importantForAccessibility).toBe('no-hide-descendants');
      expect(pill).toHaveStyle({
        backgroundColor: colors.surface,
        borderColor: colors.primaryOutline,
      });
      expect(
        within(pill).getByText('Ver receita', { includeHiddenElements: true }),
      ).toBeTruthy();

      fireEvent.press(screen.getByTestId('suggestion-photo'));
      expect(onOpenRecipe).toHaveBeenCalledWith('d-1');
    });

    it('plays the swipe peek once on the first card without deciding and never repeats', async () => {
      jest.useFakeTimers();
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
      const { round } = fakeRound([card(1), card(2)]);

      renderScreen(round);
      await act(async () => {
        await Promise.resolve();
      });
      // Spy after loading finishes so DiscoverSkeleton's own pulse animations are not counted.
      const sequenceSpy = jest.spyOn(Animated, 'sequence');

      act(() => jest.advanceTimersByTime(PEEK_DELAY_MS));

      expect(sequenceSpy).toHaveBeenCalledTimes(1);
      expect(round.approveSuggestion).not.toHaveBeenCalled();
      expect(round.discardSuggestion).not.toHaveBeenCalled();

      // Advancing to the second card does not replay the peek.
      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: 'Quero cozinhar' }));
      });
      act(() => jest.advanceTimersByTime(PEEK_DELAY_MS * 2));
      expect(sequenceSpy).toHaveBeenCalledTimes(1);
    });

    it('skips the peek completely when reduced motion is enabled', async () => {
      jest.useFakeTimers();
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);

      renderScreen(fakeRound([card(1)]).round);
      await act(async () => {
        await Promise.resolve();
      });
      const sequenceSpy = jest.spyOn(Animated, 'sequence');
      act(() => jest.advanceTimersByTime(PEEK_DELAY_MS * 2));

      expect(sequenceSpy).not.toHaveBeenCalled();
    });

    it('interrupts an active peek immediately when the user taps an action button', async () => {
      jest.useFakeTimers();
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
      const { round } = fakeRound([card(1), card(2)]);

      renderScreen(round);
      await act(async () => {
        await Promise.resolve();
      });
      const stop = jest.fn();
      const start = jest.fn();
      jest.spyOn(Animated, 'sequence').mockReturnValue({
        start,
        stop,
        reset: jest.fn(),
      });
      act(() => jest.advanceTimersByTime(PEEK_DELAY_MS));
      expect(start).toHaveBeenCalledTimes(1);

      await act(async () => {
        fireEvent.press(screen.getByRole('button', { name: 'Quero cozinhar' }));
      });

      expect(stop).toHaveBeenCalledTimes(1);
      expect(round.approveSuggestion).toHaveBeenCalledWith('s-1');
    });
  });
});
