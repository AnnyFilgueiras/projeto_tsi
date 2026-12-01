import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { act, fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import { AccessibilityInfo, BackHandler } from 'react-native';
import type { MobileDependencies, ProfileDependencies } from '../../src/app/composition';
import { createKitchenNews } from '../../src/app/composition/kitchen-news';
import {
  createSessionRecovery,
  type SessionRecovery,
} from '../../src/app/composition/session-recovery';
import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { createDirectOnlineOperationEnqueuer } from '../../src/core/sync/direct-online-operation-enqueuer-adapter';
import { createOnboardingRepository } from '../../src/features/profile/data/onboarding-repository';
import { createProfileRepository } from '../../src/features/profile/data/profile-repository';
import { restrictionProjectors } from '../../src/features/profile/data/restriction-repository';
import { createRegisterRestrictions } from '../../src/features/profile/domain/register-restrictions';
import { createFakeFetch, type FakeReply, type RecordedRequest } from '../support/fake-fetch';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';
import { createFakeReminders } from '../support/fake-reminders';

const mockCreateDependencies = jest.fn<Promise<MobileDependencies>, []>();
jest.mock('../../src/app/composition', () => ({
  createMobileDependencies: () => mockCreateDependencies(),
}));

const NOW = new Date('2026-11-24T14:05:00.000Z');
// Seed ids, so the flag/country map applies (Árabe has none: generic flag and only its region).
const FR = { id: '10000000-0000-4000-8000-000000000002', name: 'Francesa', continents: ['europe'] };
const JP = { id: '10000000-0000-4000-8000-000000000005', name: 'Japonesa', continents: ['asia'] };
const AR = {
  id: '10000000-0000-4000-8000-000000000004',
  name: 'Árabe',
  continents: ['asia', 'africa'],
};
// The fake Discover round below is empty, so Descobrir lands on its "round over" state.
const DISCOVER_TEXT = 'Rodada concluída';

type SyncHandler = (request: RecordedRequest) => FakeReply | Promise<FakeReply>;

const confirmAll: SyncHandler = (request) => ({
  status: 200,
  body: {
    results: (request.body as { operations: { opId: string }[] }).operations.map(({ opId }) => ({
      opId,
      status: 'confirmed',
      repeated: false,
      unlocks: {},
    })),
    minPackageVersion: '1.0.0',
  },
});

describe('Onboarding (UX-01A, US09, RN09, RN10)', () => {
  let db: FakeLocalDatabase;
  let syncHandler: SyncHandler;
  let sync: ReturnType<typeof createFakeFetch>;
  let profile: {
    [K in keyof ProfileDependencies]: jest.Mock;
  };
  let session: SessionRecovery;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
    syncHandler = confirmAll;
    sync = createFakeFetch({ 'POST /v1/sync/operations': (request) => syncHandler(request) });

    let nextOp = 0;
    const enqueuer = createDirectOnlineOperationEnqueuer({
      http: createFetchHttpClient({
        baseUrl: 'http://api.test',
        fetch: sync.fetch,
        tokenStore: createFakeTokenStore(tokenPair('1')),
        packageVersion: PACKAGE_VERSION,
        now: () => NOW,
      }),
      localDatabase: db,
      projectors: restrictionProjectors,
      newOperationId: () => `0192f0a0-0000-7000-8000-${String(++nextOp).padStart(12, '0')}`,
      now: () => NOW,
    });

    profile = {
      prepareAccount: jest.fn(async () => 'ready'),
      registerRestrictions: jest.fn(createRegisterRestrictions({ enqueuer, now: () => NOW })),
      listCuisines: jest.fn(async () => [FR]),
      saveCulinaryPreferences: jest.fn(async () => 'saved'),
      readProfile: jest.fn(createProfileRepository(db).read),
      revokeRestriction: jest.fn(async () => ({ status: 'removed' })),
      savePreferences: jest.fn(async () => 'saved'),
    };

    session = createSessionRecovery({
      markLost: async () => undefined,
      clearAccountCopy: async () => undefined,
      syncReminders: async () => undefined,
      resetMemory: () => undefined,
    });

    mockCreateDependencies.mockImplementation(async () => {
      return {
        session,
        localDatabase: db,
        onboarding: createOnboardingRepository(db),
        profile: profile as unknown as ProfileDependencies,
        suggestions: {
          loadSuggestions: async () => ({
            status: 'ready',
            cards: [],
            position: 1,
            total: 0,
            hasRestrictions: false,
          }),
          approveSuggestion: async () => 'done',
          discardSuggestion: async () => 'done',
          undoDiscard: () => false,
          hasPendingDiscard: () => false,
          commitDiscard: async () => 'done',
          snapshot: () => ({ cards: [], position: 1, total: 0, hasRestrictions: false }),
          photoUri: async () => null,
          invalidate: () => undefined,
          version: () => 0,
        },
        kitchenNews: createKitchenNews(),
        reminders: createFakeReminders(),
        syncInBackground: async () => undefined,
      } as Partial<MobileDependencies> as MobileDependencies;
    });
  });

  afterEach(() => db.close());

  const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
  const restrictions = () => db.rows('SELECT restriction_type, consent_at FROM restrictions_local');
  const consentBox = () =>
    screen.getByRole('checkbox', { name: 'Concordo com o uso das minhas restrições' });
  const STEP2 = /^Passo 2 de 3\. O que fica fora da sua panela\?$/;
  const STEP3 = /^Passo 3 de 3\. O que vai para a sua panela\?$/;
  const SAVE = /^Salvar e continuar/;

  async function reachRestrictions() {
    renderRouter('./app', { initialUrl: '/' });
    fireEvent.press(await screen.findByRole('button', { name: 'Começar' }));
    expect(await screen.findByRole('header', { name: STEP2 })).toBeTruthy();
  }

  async function reachCuisines() {
    await reachRestrictions();
    press('Não tenho restrições');
    expect(await screen.findByRole('header', { name: STEP3 })).toBeTruthy();
  }

  /** The handler the current step registered for the Android back button. */
  function androidBack() {
    const handlers = backSpy.mock.calls.map(([, handler]) => handler);
    return act(() => {
      handlers.at(-1)?.();
    });
  }

  let announceSpy: jest.SpyInstance;
  let backSpy: jest.SpyInstance;
  beforeEach(() => {
    // react-native's jest setup already mocks these; spying returns that mock, so clear it.
    announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announceSpy.mockClear();
    backSpy = jest.spyOn(BackHandler, 'addEventListener');
    backSpy.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());
  const announced = () => announceSpy.mock.calls.map(([message]) => message as string);

  describe('step 1: welcome', () => {
    it('reads the step count with the title', async () => {
      renderRouter('./app', { initialUrl: '/' });

      expect(
        await screen.findByRole('header', {
          name: 'Passo 1 de 3. Cozinhe o mundo, um prato por vez',
        }),
      ).toBeTruthy();
      expect(screen.getByText('Sem cadastro nem senha.')).toBeTruthy();
    });

    it('offline: burns the pot under a direct title, announces it and retries', async () => {
      profile.prepareAccount.mockResolvedValueOnce('offline');
      renderRouter('./app', { initialUrl: '/' });

      fireEvent.press(await screen.findByRole('button', { name: 'Começar' }));

      expect(await screen.findByText('PANELA QUEIMADA')).toBeTruthy();
      expect(screen.getByRole('header', { name: /Sem conexão por aqui$/ })).toBeTruthy();
      expect(
        screen.getByText(
          'Precisamos de internet neste primeiro acesso. Confira o Wi-Fi ou os dados móveis.',
        ),
      ).toBeTruthy();
      expect(announced()).toEqual(
        expect.arrayContaining([
          'Preparando sua cozinha',
          'Sem conexão. Precisamos de internet neste primeiro acesso.',
        ]),
      );

      press('Tentar novamente');
      expect(announced()).toContain('Tentando de novo');
      expect(await screen.findByRole('header', { name: STEP2 })).toBeTruthy();
    });

    describe('after a lost session (#168)', () => {
      const NOTICE = 'Sua sessão terminou. Vamos configurar de novo.';

      it('says why onboarding is back, under the title, and announces it', async () => {
        await session.restart();
        renderRouter('./app', { initialUrl: '/' });

        expect(await screen.findByText(NOTICE)).toBeTruthy();
        expect(screen.getByRole('header', { name: /Cozinhe o mundo/ })).toBeTruthy();
        expect(announced()).toContain(NOTICE);
      });

      it('gives way to an error, which matters more right now', async () => {
        await session.restart();
        profile.prepareAccount.mockResolvedValueOnce('offline');
        renderRouter('./app', { initialUrl: '/' });

        fireEvent.press(await screen.findByRole('button', { name: 'Começar' }));

        expect(await screen.findByText('PANELA QUEIMADA')).toBeTruthy();
        expect(screen.queryByText(NOTICE)).toBeNull();
      });

      it('first launch stays silent', async () => {
        renderRouter('./app', { initialUrl: '/' });

        expect(await screen.findByText('Sem cadastro nem senha.')).toBeTruthy();
        expect(screen.queryByText(NOTICE)).toBeNull();
      });
    });

    it('an unexpected failure says so plainly', async () => {
      profile.prepareAccount.mockRejectedValueOnce(new Error('boom'));
      renderRouter('./app', { initialUrl: '/' });

      fireEvent.press(await screen.findByRole('button', { name: 'Começar' }));

      expect(
        await screen.findByRole('header', { name: /Não deu para preparar sua cozinha$/ }),
      ).toBeTruthy();
      expect(screen.queryByText('Sem cadastro nem senha.')).toBeNull();
    });
  });

  describe('step 2: restrictions', () => {
    it('short path: 3 taps reach Descobrir with no restriction saved', async () => {
      renderRouter('./app', { initialUrl: '/' });

      fireEvent.press(await screen.findByRole('button', { name: 'Começar' }));
      fireEvent.press(await screen.findByRole('button', { name: 'Não tenho restrições' }));
      fireEvent.press(await screen.findByRole('button', { name: 'Ver todas as sugestões' }));

      expect(await screen.findByText(DISCOVER_TEXT)).toBeTruthy();
      expect(restrictions()).toEqual([]);
      expect(sync.requests).toHaveLength(0);
      expect(profile.saveCulinaryPreferences).not.toHaveBeenCalled();
      expect(db.rows('SELECT onboarded_at FROM profile_local')).toHaveLength(1);
    });

    it('chips read name and kind; group headers count the picks', async () => {
      await reachRestrictions();

      const lactose = screen.getByRole('checkbox', { name: 'Lactose, intolerância' });
      expect(screen.getByRole('checkbox', { name: 'Leite, alergia à proteína' })).toBeTruthy();
      expect(lactose).not.toBeChecked();

      fireEvent.press(lactose);

      expect(screen.getByRole('checkbox', { name: 'Lactose, intolerância' })).toBeChecked();
      expect(screen.getByRole('header', { name: 'Leite, 1 marcado' })).toBeTruthy();
    });

    it('one footer button: "Não tenho restrições" turns into "Salvar e continuar" with the count', async () => {
      await reachRestrictions();
      expect(screen.queryByRole('button', { name: SAVE })).toBeNull();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(screen.getByRole('checkbox', { name: 'Soja' }));

      expect(screen.queryByRole('button', { name: 'Não tenho restrições' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Salvar e continuar, 2 itens' })).toBeTruthy();
      expect(screen.getByText('FORA DA PANELA')).toBeTruthy();
      expect(screen.getByText('Amendoim e Soja')).toBeTruthy();
      expect(announced().slice(-2)).toEqual(['1 item fora da panela', '2 itens fora da panela']);
    });

    it('saves amendoim with consent_at only after the server confirms', async () => {
      let confirm!: () => void;
      syncHandler = (request) =>
        new Promise((resolve) => {
          confirm = () => resolve(confirmAll(request) as FakeReply);
        });
      await reachRestrictions();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(consentBox());
      press(SAVE);

      await waitFor(() => expect(sync.requests).toHaveLength(1));
      expect(sync.requests[0]?.body).toMatchObject({
        operations: [
          {
            type: 'restriction.register',
            payload: { restrictionType: 'amendoim', consentAt: NOW.toISOString() },
          },
        ],
      });
      expect(restrictions()).toEqual([]);

      await act(async () => confirm());

      expect(await screen.findByRole('header', { name: STEP3 })).toBeTruthy();
      expect(restrictions()).toEqual([
        { restriction_type: 'amendoim', consent_at: NOW.toISOString() },
      ]);
    });

    it('while saving: chips, consent, back button and Android back are locked', async () => {
      let confirm!: () => void;
      syncHandler = (request) =>
        new Promise((resolve) => {
          confirm = () => resolve(confirmAll(request) as FakeReply);
        });
      await reachRestrictions();
      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(consentBox());
      press(SAVE);

      await waitFor(() => expect(sync.requests).toHaveLength(1));
      expect(screen.getByRole('button', { name: 'Salvando…' })).toBeDisabled();
      expect(screen.getByText('SALVANDO')).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Amendoim' })).toBeDisabled();
      expect(consentBox()).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'Voltar' })).toBeNull();
      await androidBack();
      expect(screen.getByRole('header', { name: STEP2 })).toBeTruthy();

      await act(async () => confirm());
      expect(await screen.findByRole('header', { name: STEP3 })).toBeTruthy();
    });

    it('without consent it sends nothing, flags it in the footer and alerts on the card', async () => {
      await reachRestrictions();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      press(SAVE);

      expect(within(screen.getByTestId('consent-card')).getByRole('alert')).toHaveTextContent(
        'Marque o consentimento para salvar.',
      );
      expect(screen.getByText('FALTA UM PASSO')).toBeTruthy();
      expect(announced()).toContain('Marque o consentimento para salvar.');
      expect(profile.registerRestrictions).not.toHaveBeenCalled();
      expect(sync.requests).toHaveLength(0);
    });

    it('hides the consent card and clears the consent when every chip is unchecked', async () => {
      await reachRestrictions();
      const amendoim = () => screen.getByRole('checkbox', { name: 'Amendoim' });

      fireEvent.press(amendoim());
      fireEvent.press(consentBox());
      fireEvent.press(amendoim());

      expect(screen.queryByTestId('consent-card')).toBeNull();
      expect(screen.getByRole('button', { name: 'Não tenho restrições' })).toBeTruthy();
      fireEvent.press(amendoim());
      expect(consentBox()).not.toBeChecked();
    });

    it('offline while saving: keeps the selection and retries the same operation', async () => {
      syncHandler = () => {
        throw new TypeError('Network request failed');
      };
      await reachRestrictions();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(consentBox());
      press(SAVE);

      expect(await screen.findByText('Sem conexão. Sua seleção continua aqui.')).toBeTruthy();
      expect(screen.getByText('PANELA QUEIMADA')).toBeTruthy();
      expect(announced()).toContain('Sem conexão. Sua seleção continua aqui.');
      expect(screen.getByRole('checkbox', { name: 'Amendoim' })).toBeChecked();
      expect(restrictions()).toEqual([]);

      syncHandler = confirmAll;
      press('Tentar novamente');

      expect(await screen.findByRole('header', { name: STEP3 })).toBeTruthy();
      const opIds = sync.requests.map(
        (request) => (request.body as { operations: { opId: string }[] }).operations[0]?.opId,
      );
      expect(new Set(opIds).size).toBe(1);
      expect(restrictions()).toHaveLength(1);
    });

    it('a rejected save says so plainly and keeps the selection', async () => {
      profile.registerRestrictions.mockResolvedValueOnce({ status: 'rejected' });
      await reachRestrictions();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(consentBox());
      press(SAVE);

      expect(
        await screen.findByText('Não deu para salvar. Sua seleção continua aqui.'),
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Amendoim' })).toBeChecked();
    });

    it('a consent withdrawn after a failed save starts a new attempt (RN09)', async () => {
      syncHandler = () => {
        throw new TypeError('Network request failed');
      };
      await reachRestrictions();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Amendoim' }));
      fireEvent.press(consentBox());
      press(SAVE);
      expect(await screen.findByText('Sem conexão. Sua seleção continua aqui.')).toBeTruthy();

      fireEvent.press(consentBox());
      fireEvent.press(consentBox());
      syncHandler = confirmAll;
      press('Tentar novamente');

      expect(await screen.findByRole('header', { name: STEP3 })).toBeTruthy();
      // No pending retry: the new acceptance gets its own consentAt and opId.
      expect(profile.registerRestrictions.mock.calls[1]?.[0]).toMatchObject({ retry: undefined });
      const opIds = sync.requests.map(
        (request) => (request.body as { operations: { opId: string }[] }).operations[0]?.opId,
      );
      expect(new Set(opIds).size).toBe(2);
    });

    it('filters chips by name, kind or group, ignoring accents', async () => {
      await reachRestrictions();
      const search = () => screen.getByLabelText('Buscar alérgeno ou intolerância');

      fireEvent.changeText(search(), 'castanha');
      expect(screen.getByRole('checkbox', { name: 'Castanha-de-caju' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Castanha-do-pará' })).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: 'Amendoim' })).toBeNull();

      fireEvent.changeText(search(), 'peca');
      expect(screen.getByRole('checkbox', { name: 'Pecã' })).toBeTruthy();

      fireEvent.changeText(search(), 'intolerancia');
      expect(screen.getByRole('checkbox', { name: 'Lactose, intolerância' })).toBeTruthy();
      expect(screen.queryByRole('checkbox', { name: 'Leite, alergia à proteína' })).toBeNull();

      fireEvent.changeText(search(), 'chocolate');
      expect(screen.getByText('Nenhum alérgeno com esse nome.')).toBeTruthy();
      expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('goes back to the welcome step with the button or Android back', async () => {
      await reachRestrictions();
      press('Voltar');
      expect(await screen.findByRole('button', { name: 'Começar' })).toBeTruthy();

      press('Começar');
      expect(await screen.findByRole('header', { name: STEP2 })).toBeTruthy();
      await androidBack();
      expect(await screen.findByRole('button', { name: 'Começar' })).toBeTruthy();
    });
  });

  describe('step 3: cuisines', () => {
    it('one row per cuisine with country and region; unmapped cuisines show only the region', async () => {
      profile.listCuisines.mockResolvedValueOnce([AR, FR, JP]);
      await reachCuisines();

      expect(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Japonesa, Japão, Ásia' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Árabe, Ásia e África' })).toBeTruthy();
      expect(screen.getByText('PANELA VAZIA')).toBeTruthy();
    });

    it('searches name, country and region without accents and keeps the marked visible', async () => {
      profile.listCuisines.mockResolvedValueOnce([AR, FR, JP]);
      await reachCuisines();
      const search = () => screen.getByLabelText('Buscar culinária ou país');

      fireEvent.press(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' }));
      fireEvent.changeText(search(), 'japao');

      expect(screen.getByRole('checkbox', { name: 'Japonesa, Japão, Ásia' })).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' })).toBeChecked();
      expect(screen.queryByRole('checkbox', { name: /^Árabe/ })).toBeNull();

      fireEvent.changeText(search(), 'africa');
      expect(screen.getByRole('checkbox', { name: 'Árabe, Ásia e África' })).toBeTruthy();

      fireEvent.changeText(search(), 'peru');
      expect(screen.queryByText('Nenhuma culinária com esse nome.')).toBeNull();
      fireEvent.press(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' }));
      expect(screen.getByText('Nenhuma culinária com esse nome.')).toBeTruthy();
    });

    it('sends the chosen cuisines and finishes in Descobrir', async () => {
      await reachCuisines();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' }));
      expect(screen.getByText('NA PANELA')).toBeTruthy();
      expect(announced()).toContain('1 culinária na panela');
      press('Ver sugestões, 1 culinária');

      expect(await screen.findByText(DISCOVER_TEXT)).toBeTruthy();
      expect(profile.saveCulinaryPreferences).toHaveBeenCalledWith([FR.id]);
    });

    it('keeps the choice on screen when saving cuisines fails offline', async () => {
      profile.saveCulinaryPreferences.mockResolvedValueOnce('unavailable');
      await reachCuisines();

      fireEvent.press(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' }));
      press(/^Ver sugestões/);

      expect(await screen.findByText('Sem conexão. Suas escolhas continuam aqui.')).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Francesa, França, Europa' })).toBeChecked();
      expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeTruthy();
      expect(db.rows('SELECT onboarded_at FROM profile_local')).toHaveLength(0);
    });

    it('while the catalog loads: busy list, announcement and a disabled button', async () => {
      let resolve!: (list: readonly (typeof FR)[]) => void;
      profile.listCuisines.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
      await reachRestrictions();
      press('Não tenho restrições');

      const list = await screen.findByLabelText('Carregando culinárias');
      expect(list).toHaveProp('accessibilityState', { busy: true });
      expect(announced()).toContain('Carregando culinárias');
      expect(screen.getByRole('button', { name: 'Ver sugestões' })).toBeDisabled();
      expect(screen.queryByLabelText('Buscar culinária ou país')).toBeNull();

      await act(async () => resolve([FR]));
      expect(screen.getByRole('button', { name: 'Ver todas as sugestões' })).toBeEnabled();
    });

    it('without a local catalog the last step only offers to continue', async () => {
      profile.listCuisines.mockResolvedValueOnce([]);
      await reachRestrictions();
      press('Não tenho restrições');

      expect(
        await screen.findByText(
          'As culinárias ainda estão chegando. Você pode escolher depois no Perfil.',
        ),
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Ver/ })).toBeNull();
      press('Continuar');

      expect(await screen.findByText(DISCOVER_TEXT)).toBeTruthy();
      expect(profile.saveCulinaryPreferences).not.toHaveBeenCalled();
    });

    it('Android back returns to step 2', async () => {
      await reachCuisines();
      await androidBack();
      expect(await screen.findByRole('header', { name: STEP2 })).toBeTruthy();
    });
  });
});
