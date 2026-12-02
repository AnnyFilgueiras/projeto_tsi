import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import type {
  EnqueueResult,
  OperationEnqueuer,
  OperationRequest,
} from '../../src/core/sync/operation-enqueuer';
import type { ProgressSnapshotSource } from '../../src/features/progress/domain/progress-model';
import { loadRatingContext } from '../../src/features/progress/domain/rating-context';
import {
  MAX_RATING_TEXT_LENGTH,
  createRegisterRating,
} from '../../src/features/progress/domain/register-rating';
import {
  COUNTER_THRESHOLD,
  RatingScreen,
} from '../../src/features/progress/ui/rating/RatingScreen';
import { BADGE, CATALOG, DISH } from './fixtures';

const OP_ID = '0192f0a0-0000-7000-8000-000000000001';
const OP_ID_2 = '0192f0a0-0000-7000-8000-000000000002';

/**
 * Real RegisterRating over a scripted enqueuer: the screen is tested against the use case it
 * ships with, and the enqueuer records exactly what would go to the server.
 */
function setup({
  replies = [] as EnqueueResult['status'][],
  previousRatings = 0,
  unlocks = {},
} = {}) {
  const sent: OperationRequest[] = [];
  const enqueuer: OperationEnqueuer = {
    enqueue: async (request) => {
      sent.push(request);
      const status = replies.shift() ?? 'confirmed';
      const opId = request.opId ?? (sent.length === 1 ? OP_ID : OP_ID_2);
      if (status === 'unavailable') {
        return { status, opId, reason: 'offline', operation: { ...request, opId } as never };
      }
      if (status === 'rejected') return { status, opId, problem: undefined };
      return { status: 'confirmed', opId, repeated: false, unlocks, localCopy: 'updated' };
    },
  };
  const progress: ProgressSnapshotSource = {
    load: async () => ({
      catalog: CATALOG,
      ratings: Array.from({ length: previousRatings }, (_, index) => ({
        id: `r${index}`,
        dishId: DISH.feijoada,
        score: 8,
        date: '2026-11-01',
      })),
      unlocks: [],
      lastSyncAt: null,
    }),
  };
  const registerRating = createRegisterRating({
    enqueuer,
    progress,
    plannedItemToday: { find: async () => null },
    completionListener: { onDishCompleted: async () => undefined },
  });
  const onSaved = jest.fn();
  const onClose = jest.fn();

  render(
    <RatingScreen
      dishId={DISH.feijoada}
      loadContext={() => loadRatingContext(progress, DISH.feijoada)}
      registerRating={(input) => registerRating.execute(input)}
      onSaved={onSaved}
      onClose={onClose}
    />,
  );
  return { sent, onSaved, onClose };
}

// The 5 star buttons live inside the single adjustable control for TalkBack.
const star = (n: number) => screen.getByTestId(`star-${n}`, { includeHiddenElements: true });
const starSlider = () => screen.getByRole('adjustable', { name: 'Sua nota' });
const saveButton = () => screen.getByRole('button', { name: /Salvar avaliação|Tentar novamente/ });

describe('RatingScreen (UX-02E, US12)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  it('shows "Avaliar prato" as header, the dish name and keeps Save disabled until rated', async () => {
    setup();

    expect(screen.getByRole('header', { name: 'Avaliar prato' })).toBeTruthy();
    expect(await screen.findByText('Feijoada')).toBeTruthy();
    expect(screen.getByText('PRATO CONCLUÍDO')).toBeTruthy();
    expect(starSlider().props.accessibilityValue).toMatchObject({
      min: 0,
      max: 10,
      now: 0,
      text: 'sem nota',
    });
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText('Escolha uma nota para salvar')).toBeTruthy();
  });

  it('tapping the 4th star twice goes 4,0 → 3,5 and a 3rd tap goes back to 4,0', async () => {
    setup();
    await screen.findByText('Feijoada');

    fireEvent.press(star(4));
    expect(starSlider().props.accessibilityValue.text).toBe('4 de 5, Muito bom!');
    expect(screen.getByText('Muito bom!')).toBeTruthy();

    fireEvent.press(star(4));
    expect(starSlider().props.accessibilityValue).toMatchObject({
      now: 7,
      text: '3,5 de 5, Ficou bom',
    });
    expect(screen.getByText('Ficou bom')).toBeTruthy();

    fireEvent.press(star(4));
    expect(starSlider().props.accessibilityValue.text).toBe('4 de 5, Muito bom!');
  });

  it('TalkBack adjustable increment/decrement steps by 0,5 and reaches 0 stars (RN05)', async () => {
    setup();
    await screen.findByText('Feijoada');

    fireEvent(starSlider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(starSlider().props.accessibilityValue.text).toBe('0 de 5, Não rolou dessa vez');
    expect(screen.getByText('Não rolou dessa vez')).toBeTruthy();
    expect(saveButton()).toBeEnabled();
    expect(screen.queryByText('Escolha uma nota para salvar')).toBeNull();

    fireEvent(starSlider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent(starSlider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(starSlider().props.accessibilityValue.text).toBe('1 de 5, Dá para melhorar');
  });

  it('saves with only the score (score 7 for 3,5 stars) and replaces with Celebration', async () => {
    const { sent, onSaved } = setup({
      unlocks: { evolutions: [DISH.feijoadaLight], badgeAwards: [BADGE.firstDish] },
    });
    await screen.findByText('Feijoada');

    fireEvent.press(star(4));
    fireEvent.press(star(4));
    fireEvent.press(saveButton());

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent).toEqual([
      { type: 'rating.register', payload: { dishId: DISH.feijoada, score: 7, itemId: null } },
    ]);
    expect(onSaved).toHaveBeenCalledWith({
      dishId: DISH.feijoada,
      ratingId: OP_ID,
      evolutions: DISH.feijoadaLight,
      badges: BADGE.firstDish,
      repeat: '0',
    });
  });

  it('shows character counters only near the 500-char limit and shows Toque Pessoal for changes', async () => {
    const { sent } = setup();
    await screen.findByText('Feijoada');

    fireEvent.press(star(5));
    fireEvent.changeText(screen.getByLabelText('Relato pessoal'), '  Ficou ótimo com pão. ');
    expect(screen.queryByText(/\/500$/)).toBeNull();
    expect(screen.queryByText('Conta para Toque Pessoal')).toBeNull();

    const longComment = 'a'.repeat(COUNTER_THRESHOLD);
    fireEvent.changeText(screen.getByLabelText('Relato pessoal'), longComment);
    expect(screen.getByText(`${COUNTER_THRESHOLD}/${MAX_RATING_TEXT_LENGTH}`)).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Alterações que eu fiz'), 'Sem linguiça');
    expect(screen.getByText('Conta para Toque Pessoal')).toBeTruthy();
    fireEvent.press(saveButton());

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.payload).toEqual({
      dishId: DISH.feijoada,
      score: 10,
      comment: longComment,
      changes: 'Sem linguiça',
      itemId: null,
    });
  });

  it('offline: shows burnt pot alert above Save, keeps draft and resends the same opId', async () => {
    const { sent, onSaved } = setup({ replies: ['unavailable'] });
    await screen.findByText('Feijoada');

    fireEvent.press(star(3));
    fireEvent.changeText(screen.getByLabelText('Relato pessoal'), 'Bom');
    fireEvent.press(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert.props.accessibilityLabel).toBe('Sem conexão. Sua avaliação continua aqui.');
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeEnabled();
    expect(screen.getByLabelText('Relato pessoal').props.value).toBe('Bom');
    expect(onSaved).not.toHaveBeenCalled();

    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(sent.map((request) => request.opId)).toEqual([undefined, OP_ID]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ ratingId: OP_ID }));
  });

  it('offline then edited draft: the next save is a new operation', async () => {
    const { sent } = setup({ replies: ['unavailable'] });
    await screen.findByText('Feijoada');

    fireEvent.press(star(3));
    fireEvent.press(saveButton());
    await screen.findByRole('alert');

    fireEvent.press(star(4));
    expect(saveButton()).toHaveTextContent('Salvar avaliação');
    fireEvent.press(saveButton());

    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.opId).toBeUndefined();
  });

  it('offline then same score via clamped adjustable action: keeps the same opId', async () => {
    const { sent } = setup({ replies: ['unavailable'] });
    await screen.findByText('Feijoada');

    fireEvent.press(star(5));
    fireEvent.press(saveButton());
    await screen.findByRole('alert');

    fireEvent(starSlider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]?.opId).toBe(OP_ID);
  });

  it('rejected: shows burnt pot alert with direct message and keeps the draft', async () => {
    const { onSaved } = setup({ replies: ['rejected'] });
    await screen.findByText('Feijoada');

    fireEvent.press(star(2));
    fireEvent.press(saveButton());

    const alert = await screen.findByRole('alert');
    expect(alert.props.accessibilityLabel).toBe(
      'Não deu para salvar. Sua avaliação continua aqui.',
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('RN06: explains the new entry only when the dish was rated before', async () => {
    setup({ previousRatings: 2 });

    expect(
      await screen.findByText('Você já preparou este prato 2 vezes. Este será um novo registro.'),
    ).toBeTruthy();
  });

  it('has no repeat note for a first rating', async () => {
    setup();
    await screen.findByText('Feijoada');

    expect(screen.queryByText(/Você já preparou/)).toBeNull();
  });

  it('marks the Celebration as a repeat', async () => {
    const { onSaved } = setup({ previousRatings: 1 });
    await screen.findByText(/1 vez\./);

    fireEvent.press(star(5));
    fireEvent.press(saveButton());

    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ repeat: '1', evolutions: '', badges: '' }),
      ),
    );
  });

  it('closes without saving', async () => {
    const { sent, onClose } = setup();
    await screen.findByText('Feijoada');

    fireEvent.press(screen.getByRole('button', { name: 'Fechar' }));

    expect(onClose).toHaveBeenCalled();
    expect(sent).toEqual([]);
  });
});
