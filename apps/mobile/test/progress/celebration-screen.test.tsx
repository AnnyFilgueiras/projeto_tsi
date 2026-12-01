import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { FC } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import type {
  ProgressSnapshot,
  StoredRating,
} from '../../src/features/progress/domain/progress-model';
import {
  CelebrationScreen,
  type CelebrationRouteParams,
} from '../../src/features/progress/ui/celebration/CelebrationScreen';
import { BADGE_ICONS } from '../../src/shared/ui';
import { BADGE, CATALOG, DISH } from './fixtures';

const RATING_ID = 'r0000000-0000-4000-8000-000000000001';

function rating(overrides: Partial<StoredRating> = {}): StoredRating {
  return { id: RATING_ID, dishId: DISH.feijoada, score: 9, date: '2026-11-25', ...overrides };
}

function setup(
  ratings: StoredRating[],
  params: Partial<CelebrationRouteParams> = {},
  load?: () => Promise<ProgressSnapshot>,
) {
  const progress = {
    load: jest.fn(
      load ?? (async () => ({ catalog: CATALOG, ratings, unlocks: [], lastSyncAt: null })),
    ),
  };
  const callbacks = {
    onOpenDish: jest.fn(),
    onOpenCollection: jest.fn(),
    onGoToKitchen: jest.fn(),
  };
  render(
    <CelebrationScreen
      progress={progress}
      routeParams={{
        dishId: DISH.feijoada,
        ratingId: RATING_ID,
        evolutions: '',
        badges: '',
        repeat: '0',
        ...params,
      }}
      {...callbacks}
    />,
  );
  return callbacks;
}

describe('CelebrationScreen (§9, #84, UX-02E #141)', () => {
  let announceSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    announceSpy = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it('state 1: pot, confirmation, cuisine progress, unlocked evolution, earned badge and one-sentence summary', async () => {
    const { onOpenDish, onOpenCollection } = setup([rating()], {
      evolutions: DISH.feijoadaLight,
      badges: BADGE.firstDish,
    });

    expect(await screen.findByRole('header', { name: 'Prato concluído!' })).toBeTruthy();
    expect(screen.getByText('Feijoada')).toBeTruthy();
    expect(screen.getByTestId('celebration-pot', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.queryByTestId('celebration-confetti', { includeHiddenElements: true }),
    ).toBeNull();
    expect(screen.getByLabelText('Sua nota: 4,5 de 5 estrelas')).toBeTruthy();
    expect(screen.getByText('Faltam 3 pratos da culinária Brasileira')).toBeTruthy();
    expect(screen.getByLabelText('Culinária Brasileira: 1 de 4 pratos')).toBeTruthy();
    expect(screen.getByText('EVOLUÇÃO DESBLOQUEADA')).toBeTruthy();
    expect(screen.getByText('NÍVEL 2')).toBeTruthy();
    expect(screen.getByText('Feijoada leve')).toBeTruthy();
    expect(screen.getByText('BADGE CONQUISTADO')).toBeTruthy();
    expect(screen.getByText('Primeiro prato')).toBeTruthy();
    expect(screen.getByText('Conclua um prato.')).toBeTruthy();
    expect(screen.getByText('É seu para sempre.')).toBeTruthy();

    await waitFor(() =>
      expect(announceSpy).toHaveBeenCalledWith(
        'Prato concluído. Nota 4,5. Faltam 3 pratos da culinária Brasileira. Evolução desbloqueada: Feijoada leve. Badge Primeiro prato.',
      ),
    );

    fireEvent.press(screen.getByRole('button', { name: 'Conhecer' }));
    fireEvent.press(screen.getByRole('button', { name: 'Ver na Coleção' }));
    expect(onOpenDish).toHaveBeenCalledWith(DISH.feijoadaLight);
    expect(onOpenCollection).toHaveBeenCalledWith('badges');
  });

  it('state 2: only two exits (Collection and Kitchen, no "Descobrir mais")', async () => {
    const { onOpenCollection, onGoToKitchen } = setup([rating()]);

    expect(await screen.findByText('Faltam 3 pratos da culinária Brasileira')).toBeTruthy();
    expect(screen.queryByText('EVOLUÇÃO DESBLOQUEADA')).toBeNull();
    expect(screen.queryByText('É seu para sempre.')).toBeNull();
    expect(screen.queryByText('Descobrir mais')).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Ver na Coleção' }));
    fireEvent.press(screen.getByRole('button', { name: 'Voltar para Cozinha' }));
    expect(onOpenCollection).toHaveBeenCalledWith('cuisines');
    expect(onGoToKitchen).toHaveBeenCalled();
  });

  it('state 3: a repeat shows the preparation count and badges, without cuisine progress or confetti', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    setup(
      [
        rating({ changes: 'Sem linguiça' }),
        rating({ id: 'r-old', date: '2026-11-01' }),
        rating({ id: 'r-older', date: '2026-10-01' }),
      ],
      { repeat: '1', badges: BADGE.firstAdaptation },
    );

    expect(await screen.findByText('Mais um registro!')).toBeTruthy();
    expect(screen.getByText('Você já registrou 3 preparos deste prato.')).toBeTruthy();
    expect(screen.getByText('Do meu jeito')).toBeTruthy();
    expect(screen.queryByText(/culinária Brasileira/)).toBeNull();
    expect(
      screen.queryByTestId('celebration-confetti', { includeHiddenElements: true }),
    ).toBeNull();
  });

  it('renders decorative confetti hidden from screen readers when motion is allowed on first completion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    setup([rating()]);

    expect(await screen.findByText('Prato concluído!')).toBeTruthy();
    const confetti = await screen.findByTestId('celebration-confetti', {
      includeHiddenElements: true,
    });
    expect(confetti.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('a failed local read still confirms the save and offers the exits', async () => {
    setup([], { badges: BADGE.firstDish }, async () => {
      throw new Error('locked');
    });

    expect(await screen.findByText('Avaliação salva!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver na Coleção' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Voltar para Cozinha' })).toBeTruthy();
  });

  it('GAM-03: renders known iconKey SVG on Celebration badges and falls back to generic when absent or unknown', async () => {
    const TestBadgeSvg: FC<SvgProps> = (props) => <View {...props} />;
    const registry = BADGE_ICONS as Record<string, FC<SvgProps>>;
    registry['celebration-emblem'] = TestBadgeSvg;

    try {
      const [first, second, third] = CATALOG.badgeDefinitions;
      setup(
        [rating()],
        { badges: `${BADGE.firstDish},${BADGE.twoCuisines},${BADGE.firstAdaptation}` },
        async () => ({
          catalog: {
            ...CATALOG,
            badgeDefinitions: [
              { ...first!, iconKey: 'celebration-emblem' },
              { ...second!, iconKey: 'unknown-emblem' },
              third!,
            ],
          },
          ratings: [rating()],
          unlocks: [],
          lastSyncAt: null,
        }),
      );

      expect(
        await screen.findByTestId('badge-icon-celebration-emblem', { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(
        screen.getAllByTestId('badge-icon-badge', { includeHiddenElements: true }),
      ).toHaveLength(2);
    } finally {
      delete registry['celebration-emblem'];
    }
  });
});
