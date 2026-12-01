import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Modal } from 'react-native';
import type { ProfileSnapshot } from '../../src/features/profile/domain/profile-snapshot';
import type {
  RegisterRestrictionsInput,
  RegisterRestrictionsResult,
} from '../../src/features/profile/domain/register-restrictions';
import type {
  RevokeRestrictionInput,
  RevokeRestrictionResult,
} from '../../src/features/profile/domain/revoke-restriction';
import {
  type SavePreferencesResult,
  preferencesDiffer,
} from '../../src/features/profile/domain/save-culinary-preferences';
import { ProfileScreen } from '../../src/features/profile/ui/ProfileScreen';
import { SCOPE_BANNER_TEXT } from '../../src/shared/ui/allergen/copy';

// Local-time constructor: the labels read local time, so the day never shifts with TZ.
const CONSENT_AT = new Date(2026, 10, 23, 14, 5);
const FR = { id: 'c-fr', name: 'Francesa', continents: ['europe'] };
const TH = { id: 'c-th', name: 'Tailandesa', continents: ['asia'] };
const OFFLINE_RETRY = { operation: {} as never };
const EMPTY_TEXT = 'Alguém tem alergia ou intolerância? Adicione para filtrarmos as sugestões.';

/**
 * In-memory profile: `revoke`/`register` change it only when their scripted answer confirms,
 * mirroring ADR-008 Stage 1 (local copy changes after the server).
 */
function fakeProfile(initial: Partial<ProfileSnapshot> = {}) {
  let state: ProfileSnapshot = {
    restrictions: [],
    consentAt: null,
    preferences: [],
    lastSyncAt: null,
    ...initial,
  };
  const revokeReplies: RevokeRestrictionResult['status'][] = [];
  const registerReplies: RegisterRestrictionsResult['status'][] = [];
  const preferenceReplies: SavePreferencesResult[] = [];

  const revokeRestriction = jest.fn(
    async ({ code }: RevokeRestrictionInput): Promise<RevokeRestrictionResult> => {
      const status = revokeReplies.shift() ?? 'removed';
      if (status === 'unavailable') return { status, retry: OFFLINE_RETRY };
      if (status === 'rejected') return { status };
      const restrictions = state.restrictions.filter((item) => item !== code);
      state = { ...state, restrictions, consentAt: restrictions.length ? state.consentAt : null };
      return { status };
    },
  );

  const registerRestrictions = jest.fn(
    async ({
      codes,
      consented,
    }: RegisterRestrictionsInput): Promise<RegisterRestrictionsResult> => {
      if (!consented) return { status: 'consent-required' };
      const status = registerReplies.shift() ?? 'saved';
      if (status === 'unavailable') {
        return { status, retry: { consentAt: '', confirmed: [], pending: {} } };
      }
      if (status !== 'saved') return { status } as RegisterRestrictionsResult;
      state = {
        ...state,
        restrictions: [...state.restrictions, ...codes].sort(),
        consentAt: state.consentAt ?? CONSENT_AT,
      };
      return { status: 'saved' };
    },
  );

  const savePreferences = jest.fn(async (ids: readonly string[]) => {
    const reply = preferenceReplies.shift() ?? 'saved';
    if (reply === 'saved') state = { ...state, preferences: ids };
    return reply;
  });

  return {
    props: {
      readProfile: jest.fn(async () => state),
      listCuisines: jest.fn(async () => [FR, TH]),
      registerRestrictions,
      revokeRestriction,
      savePreferences,
    },
    revokeReplies,
    registerReplies,
    preferenceReplies,
  };
}

const withPeanut = { restrictions: ['amendoim'], consentAt: CONSENT_AT };

/** Android back on the sheet that is open (the hardware key calls `onRequestClose`). */
function pressAndroidBack() {
  const open = screen.UNSAFE_getAllByType(Modal).filter((modal) => modal.props.visible);
  expect(open).toHaveLength(1);
  open[0]!.props.onRequestClose();
}

async function openCuisines() {
  fireEvent.press(await screen.findByRole('button', { name: 'Editar cozinhas preferidas' }));
  return screen.getByTestId('cuisines-sheet');
}

afterEach(() => jest.restoreAllMocks());

// Closing a sheet hands the focus back after a short delay (WCAG 2.4.3); let the last one fire
// before Jest tears the environment down.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 300)));

describe('preferencesDiffer (RN10 batch editor)', () => {
  it('ignores order and spots additions, removals and swaps', () => {
    expect(preferencesDiffer(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(preferencesDiffer([], [])).toBe(false);
    expect(preferencesDiffer(['a'], ['a', 'b'])).toBe(true);
    expect(preferencesDiffer(['a', 'b'], ['a'])).toBe(true);
    expect(preferencesDiffer(['a'], ['b'])).toBe(true);
    expect(preferencesDiffer(['a'], [])).toBe(true);
  });
});

describe('ProfileScreen (US09, RN09, RN10, #78, UX-02 #143)', () => {
  it('shows a busy skeleton while the profile is read', async () => {
    const { props } = fakeProfile();
    render(<ProfileScreen {...props} />);

    expect(screen.getByTestId('profile-loading')).toHaveProp('accessibilityState', { busy: true });
    expect(screen.getByRole('header', { name: 'Perfil' })).toBeTruthy();
    expect(await screen.findByText(EMPTY_TEXT)).toBeTruthy();
  });

  it('burns the pot when the profile cannot be read, and reloads on retry', async () => {
    // Without the pot swap the reload shows at once; the swap itself is the pot's own test.
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { props } = fakeProfile(withPeanut);
    props.readProfile.mockRejectedValueOnce(new Error('disk'));
    render(<ProfileScreen {...props} />);

    expect(await screen.findByRole('alert')).toHaveProp(
      'accessibilityLabel',
      'Não foi possível abrir seu perfil. Tente de novo em alguns instantes.',
    );
    expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByTestId('restriction-amendoim')).toBeTruthy();
    expect(props.readProfile).toHaveBeenCalledTimes(2);
  });

  it('opens on the account placeholder, with Nome and E-mail read as unavailable', async () => {
    const { props } = fakeProfile({ lastSyncAt: new Date(2026, 10, 24, 14, 32) });
    render(<ProfileScreen {...props} />);

    expect(await screen.findByText('Seu nome aparece aqui')).toBeTruthy();
    expect(screen.getByText('Conta anônima neste aparelho')).toBeTruthy();
    expect(screen.getByText('Disponível offline · atualizado em 24/11 às 14:32')).toBeTruthy();
    expect(screen.getByLabelText('Foto de perfil, em breve')).toBeTruthy();
    expect(screen.getByLabelText('Nome, em breve, indisponível')).toHaveProp('accessibilityState', {
      disabled: true,
    });
    expect(screen.getByLabelText('E-mail, em breve, indisponível')).toHaveProp(
      'accessibilityState',
      { disabled: true },
    );
    // The removed placeholder's technical details stay out (#78).
    expect(screen.queryByText(/Servidor/)).toBeNull();
  });

  it('lists restrictions with name and kind, the RN16 banner and the "Protegidas" badge', async () => {
    const { props } = fakeProfile({
      restrictions: ['amendoim', 'lactose'],
      consentAt: CONSENT_AT,
    });
    render(<ProfileScreen {...props} />);

    expect(await screen.findByLabelText('Lactose, intolerância')).toBeTruthy();
    expect(screen.getByLabelText('Amendoim')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remover Lactose' })).toBeTruthy();
    expect(screen.getByText(SCOPE_BANNER_TEXT)).toBeTruthy();

    // ACESSIBILIDADE.md wins on what the reader says; the bubble keeps the prototype's text.
    const badge = screen.getByRole('button', {
      name: 'Protegidas, consentimento em 23 de novembro',
    });
    expect(badge).toHaveProp('accessibilityState', { expanded: false });
    const tip = 'Consentimento em 23/11/2026 às 14:05';
    // The bubble is visual only (the badge label already says it), hence `includeHiddenElements`.
    expect(screen.queryByText(tip, { includeHiddenElements: true })).toBeNull();

    fireEvent.press(badge);
    expect(screen.getByText(tip, { includeHiddenElements: true })).toBeTruthy();
    expect(badge).toHaveProp('accessibilityState', { expanded: true });
  });

  it('gives the 32 px X an 8 dp hit slop on every side (48 dp target)', async () => {
    const { props } = fakeProfile(withPeanut);
    render(<ProfileScreen {...props} />);

    expect(await screen.findByRole('button', { name: 'Remover Amendoim' })).toHaveProp(
      'hitSlop',
      8,
    );
  });

  it('shows the empty state without the RN16 banner', async () => {
    const { props } = fakeProfile();
    render(<ProfileScreen {...props} />);

    expect(await screen.findByText(EMPTY_TEXT)).toBeTruthy();
    expect(screen.queryByText(SCOPE_BANNER_TEXT)).toBeNull();
    expect(screen.queryByRole('button', { name: /Protegidas/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Adicionar restrição' })).toBeTruthy();
  });

  it('warns that removing the last restriction withdraws the consent, then shows the empty state', async () => {
    const { props } = fakeProfile(withPeanut);
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Remover Amendoim' }));
    const sheet = screen.getByTestId('remove-restriction-sheet');
    expect(within(sheet).getByRole('header', { name: 'Remover Amendoim?' })).toBeTruthy();
    expect(within(sheet).getByText('Pratos com amendoim podem voltar às sugestões.')).toBeTruthy();
    expect(within(sheet).getByText('Seu consentimento também será retirado.')).toBeTruthy();

    fireEvent.press(within(sheet).getByRole('button', { name: 'Remover' }));

    expect(await screen.findByText(EMPTY_TEXT)).toBeTruthy();
    expect(props.revokeRestriction).toHaveBeenCalledWith({ code: 'amendoim', retry: undefined });
    expect(screen.queryByRole('button', { name: /Protegidas/ })).toBeNull();
    expect(screen.getByText('Amendoim removido. As sugestões foram atualizadas.')).toBeTruthy();
  });

  it('does not mention consent when other restrictions remain', async () => {
    const { props } = fakeProfile({ restrictions: ['amendoim', 'soja'], consentAt: CONSENT_AT });
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Remover Soja' }));

    const sheet = screen.getByTestId('remove-restriction-sheet');
    expect(within(sheet).getByText('Pratos com soja podem voltar às sugestões.')).toBeTruthy();
    expect(within(sheet).queryByText('Seu consentimento também será retirado.')).toBeNull();
  });

  it('keeps the chip when offline, shows the burnt note and retries with the same operation', async () => {
    const { props, revokeReplies } = fakeProfile(withPeanut);
    revokeReplies.push('unavailable');
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Remover Amendoim' }));
    fireEvent.press(screen.getByRole('button', { name: 'Remover' }));

    const note = await screen.findByTestId('sheet-error');
    expect(note).toHaveProp('accessibilityLabel', 'Sem conexão. Nada foi alterado.');
    expect(within(note).getByText('PANELA QUEIMADA')).toBeTruthy();
    expect(screen.getByTestId('restriction-amendoim')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));

    await waitFor(() => expect(screen.queryByTestId('restriction-amendoim')).toBeNull());
    expect(props.revokeRestriction).toHaveBeenLastCalledWith({
      code: 'amendoim',
      retry: OFFLINE_RETRY,
    });
  });

  it('sends one revoke for a double tap on "Remover"', async () => {
    const { props } = fakeProfile(withPeanut);
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Remover Amendoim' }));
    const confirm = screen.getByRole('button', { name: 'Remover' });
    fireEvent.press(confirm);
    fireEvent.press(confirm);

    await waitFor(() => expect(screen.queryByTestId('restriction-amendoim')).toBeNull());
    expect(props.revokeRestriction).toHaveBeenCalledTimes(1);
  });

  it('asks for consent again when adding after the last restriction was revoked', async () => {
    const { props } = fakeProfile();
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Adicionar restrição' }));
    const sheet = screen.getByTestId('add-restriction-sheet');
    fireEvent.press(within(sheet).getByRole('checkbox', { name: 'Ovos' }));
    expect(within(sheet).getByTestId('consent-card')).toBeTruthy();

    fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar, 1 item' }));
    expect(await within(sheet).findByText('Marque o consentimento para salvar.')).toBeTruthy();
    expect(props.registerRestrictions).not.toHaveBeenCalled();

    fireEvent.press(within(sheet).getByRole('checkbox', { name: /Concordo/ }));
    fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar, 1 item' }));

    expect(await screen.findByTestId('restriction-ovo')).toBeTruthy();
    expect(screen.getByText('Restrição adicionada. As sugestões foram atualizadas.')).toBeTruthy();
  });

  it('adds without asking again while consent is on record, hiding active codes', async () => {
    const { props } = fakeProfile(withPeanut);
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Adicionar' }));
    const sheet = screen.getByTestId('add-restriction-sheet');
    expect(within(sheet).queryByRole('checkbox', { name: 'Amendoim' })).toBeNull();

    fireEvent.press(within(sheet).getByRole('checkbox', { name: 'Ovos' }));
    fireEvent.press(within(sheet).getByRole('checkbox', { name: 'Soja' }));
    expect(within(sheet).queryByTestId('consent-card')).toBeNull();
    fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar, 2 itens' }));

    expect(await screen.findByTestId('restriction-ovo')).toBeTruthy();
    expect(props.registerRestrictions).toHaveBeenCalledWith({
      codes: ['ovo', 'soja'],
      consented: true,
      retry: undefined,
    });
  });

  it('keeps the picks and drops the stale retry when the selection changes after going offline', async () => {
    const { props, registerReplies } = fakeProfile(withPeanut);
    registerReplies.push('unavailable');
    render(<ProfileScreen {...props} />);

    fireEvent.press(await screen.findByRole('button', { name: 'Adicionar' }));
    const sheet = screen.getByTestId('add-restriction-sheet');
    fireEvent.press(within(sheet).getByRole('checkbox', { name: 'Ovos' }));
    fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar, 1 item' }));

    expect(await within(sheet).findByTestId('sheet-error')).toBeTruthy();
    expect(within(sheet).getByRole('checkbox', { name: 'Ovos' })).toBeChecked();

    fireEvent.press(within(sheet).getByRole('checkbox', { name: 'Soja' }));
    fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar, 2 itens' }));

    expect(await screen.findByTestId('restriction-soja')).toBeTruthy();
    expect(props.registerRestrictions).toHaveBeenLastCalledWith({
      codes: ['ovo', 'soja'],
      consented: true,
      retry: undefined,
    });
  });

  it('shows the "Lembretes" row with its summary and opens the Reminders screen', async () => {
    const { props } = fakeProfile();
    const onOpenReminders = jest.fn();
    render(
      <ProfileScreen
        {...props}
        reminderSummary="No dia, 09:00"
        onOpenReminders={onOpenReminders}
      />,
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Lembretes, No dia, 09:00' }));

    expect(screen.getByText('No dia, 09:00')).toBeTruthy();
    expect(onOpenReminders).toHaveBeenCalledTimes(1);
  });

  describe('screen reader focus (WCAG 2.4.3)', () => {
    /** Host node the last focus event went to, read as its accessible name. */
    function lastFocused(focus: jest.SpyInstance) {
      const node = focus.mock.calls.at(-1)?.[0] as { props?: Record<string, unknown> } | undefined;
      return node?.props;
    }

    it('returns to the sheet title after "Continuar editando"', async () => {
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => {});
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      // Let the opening focus (after the slide-in) land first, so it cannot mask the result.
      await waitFor(() => expect(lastFocused(focus)?.children).toBe('Cozinhas preferidas'));
      fireEvent.press(within(sheet).getByTestId(`cuisine-${TH.id}`));
      fireEvent.press(within(sheet).getByRole('button', { name: 'Cancelar' }));
      await waitFor(() => expect(lastFocused(focus)?.children).toBe('Descartar alterações?'));

      fireEvent.press(screen.getByRole('button', { name: 'Continuar editando' }));

      await waitFor(() => expect(lastFocused(focus)?.children).toBe('Cozinhas preferidas'));
      expect(lastFocused(focus)?.accessibilityRole).toBe('header');
    });

    it('moves on to the "Restrições" title once the last chip is removed', async () => {
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => {});
      const { props } = fakeProfile(withPeanut);
      render(<ProfileScreen {...props} />);
      fireEvent.press(await screen.findByRole('button', { name: 'Remover Amendoim' }));

      // A device read slower than the 100 ms focus hand-off: the focus must still wait for it.
      const read = props.readProfile.getMockImplementation()!;
      props.readProfile.mockImplementation(
        () => new Promise((resolve) => setTimeout(() => resolve(read()), 250)),
      );
      fireEvent.press(screen.getByRole('button', { name: 'Remover' }));

      expect(await screen.findByText(EMPTY_TEXT)).toBeTruthy();
      await waitFor(() => expect(lastFocused(focus)?.children).toBe('Restrições'));
    });

    it('moves on to "Adicionar" when other restrictions remain', async () => {
      const focus = jest
        .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
        .mockImplementation(() => {});
      const { props } = fakeProfile({ restrictions: ['amendoim', 'soja'], consentAt: CONSENT_AT });
      render(<ProfileScreen {...props} />);

      fireEvent.press(await screen.findByRole('button', { name: 'Remover Soja' }));
      fireEvent.press(screen.getByRole('button', { name: 'Remover' }));

      await waitFor(() => expect(screen.queryByTestId('restriction-soja')).toBeNull());
      await waitFor(() => expect(lastFocused(focus)?.accessibilityLabel).toBe('Adicionar'));
    });
  });

  describe('cuisines', () => {
    it('shows the chosen cuisines as read-only flag pills', async () => {
      const { props } = fakeProfile({ preferences: [TH.id] });
      render(<ProfileScreen {...props} />);

      expect(await screen.findByTestId(`preferred-${TH.id}`)).toBeTruthy();
      expect(screen.queryByTestId(`preferred-${FR.id}`)).toBeNull();
    });

    it('says all cuisines are suggested when none is chosen', async () => {
      const { props } = fakeProfile();
      render(<ProfileScreen {...props} />);

      expect(
        await screen.findByText('Nenhuma escolhida. Sugerimos de todas as culinárias.'),
      ).toBeTruthy();
    });

    it('offers only "Fechar" until something changes, and closes without asking', async () => {
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      expect(within(sheet).queryByRole('button', { name: 'Salvar' })).toBeNull();

      fireEvent.press(within(sheet).getByRole('button', { name: 'Fechar' }));

      expect(screen.queryByTestId('cuisines-sheet')).toBeNull();
      expect(screen.queryByText('Descartar alterações?')).toBeNull();
    });

    it('saves every change in a single call, even on a double tap', async () => {
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      fireEvent.press(within(sheet).getByTestId(`cuisine-${TH.id}`));
      fireEvent.press(within(sheet).getByTestId(`cuisine-${FR.id}`));
      fireEvent.press(within(sheet).getByTestId(`cuisine-${FR.id}`));
      expect(props.savePreferences).not.toHaveBeenCalled();

      const save = within(sheet).getByRole('button', { name: 'Salvar' });
      fireEvent.press(save);
      fireEvent.press(save);

      expect(
        await screen.findByText('Cozinhas salvas. As sugestões foram atualizadas.'),
      ).toBeTruthy();
      expect(props.savePreferences).toHaveBeenCalledTimes(1);
      expect(props.savePreferences).toHaveBeenCalledWith([FR.id, TH.id]);
      expect(screen.getByTestId(`preferred-${TH.id}`)).toBeTruthy();
    });

    it('keeps the edited choice in the sheet when offline, then saves on retry', async () => {
      const { props, preferenceReplies } = fakeProfile({ preferences: [FR.id] });
      preferenceReplies.push('unavailable');
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      fireEvent.press(within(sheet).getByTestId(`cuisine-${TH.id}`));
      fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar' }));

      expect(await within(sheet).findByTestId('sheet-error')).toHaveProp(
        'accessibilityLabel',
        'Sem conexão. Nada foi alterado.',
      );
      expect(within(sheet).getByTestId(`cuisine-${TH.id}`)).toBeChecked();
      expect(screen.queryByTestId(`preferred-${TH.id}`)).toBeNull();

      fireEvent.press(within(sheet).getByRole('button', { name: 'Tentar novamente' }));

      expect(await screen.findByTestId(`preferred-${TH.id}`)).toBeTruthy();
      expect(props.savePreferences).toHaveBeenCalledTimes(2);
    });

    it('sends an empty list when the last cuisine is unchecked (RN10)', async () => {
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      fireEvent.press(within(sheet).getByTestId(`cuisine-${FR.id}`));
      fireEvent.press(within(sheet).getByRole('button', { name: 'Salvar' }));

      await waitFor(() => expect(props.savePreferences).toHaveBeenCalledWith([]));
      expect(
        await screen.findByText('Nenhuma escolhida. Sugerimos de todas as culinárias.'),
      ).toBeTruthy();
    });

    it('asks "Descartar alterações?" on Cancelar with a change; keeps or drops the edit', async () => {
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      let sheet = await openCuisines();
      fireEvent.press(within(sheet).getByTestId(`cuisine-${TH.id}`));
      fireEvent.press(within(sheet).getByRole('button', { name: 'Cancelar' }));

      const dialog = screen.getByTestId('discard-dialog');
      expect(within(dialog).getByRole('header', { name: 'Descartar alterações?' })).toBeTruthy();

      fireEvent.press(within(dialog).getByRole('button', { name: 'Continuar editando' }));
      expect(screen.queryByTestId('discard-dialog')).toBeNull();
      expect(within(sheet).getByTestId(`cuisine-${TH.id}`)).toBeChecked();

      fireEvent.press(within(sheet).getByRole('button', { name: 'Cancelar' }));
      fireEvent.press(screen.getByRole('button', { name: 'Descartar' }));

      expect(screen.queryByTestId('cuisines-sheet')).toBeNull();
      expect(props.savePreferences).not.toHaveBeenCalled();

      // The next opening starts from what is saved, not from the discarded edit.
      sheet = await openCuisines();
      expect(within(sheet).getByTestId(`cuisine-${TH.id}`)).not.toBeChecked();
    });

    it('routes Android back through the same guard and never discards silently', async () => {
      const { props } = fakeProfile({ preferences: [FR.id] });
      render(<ProfileScreen {...props} />);

      const sheet = await openCuisines();
      fireEvent.press(within(sheet).getByTestId(`cuisine-${TH.id}`));

      pressAndroidBack();
      expect(screen.getByTestId('discard-dialog')).toBeTruthy();

      // Back with the dialog up = "Continuar editando".
      pressAndroidBack();
      expect(screen.queryByTestId('discard-dialog')).toBeNull();
      expect(within(sheet).getByTestId(`cuisine-${TH.id}`)).toBeChecked();
    });
  });
});
