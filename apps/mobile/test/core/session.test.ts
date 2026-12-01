import { PACKAGE_VERSION } from '@panelada/allergen-rules/rules';
import { createFetchHttpClient } from '../../src/core/network/fetch-http-client-adapter';
import { SessionExpiredError, SessionLostError } from '../../src/core/network/http-errors';
import { createSessionGate } from '../../src/core/network/session';
import { createFakeFetch } from '../support/fake-fetch';
import { createFakeTokenStore, tokenPair } from '../support/fake-token-store';

const CREATE_ACCOUNT = 'POST /v1/accounts/anonymous';

function setup({
  tokens = createFakeTokenStore(null),
  hasCopy = false,
}: { tokens?: ReturnType<typeof createFakeTokenStore>; hasCopy?: boolean } = {}) {
  const fake = createFakeFetch({
    [CREATE_ACCOUNT]: () => ({
      status: 201,
      body: { accountId: '00000000-0000-0000-0000-000000000001', tokens: tokenPair('anon') },
    }),
  });
  const http = createFetchHttpClient({
    baseUrl: 'http://api.test',
    fetch: fake.fetch,
    tokenStore: tokens,
    packageVersion: PACKAGE_VERSION,
    now: () => new Date('2026-11-23T12:00:00.000Z'),
  });
  const calls: string[] = [];
  const recover = jest.fn(async () => {
    calls.push('recover');
  });
  const onSessionLost = jest.fn();
  const gate = createSessionGate({
    http,
    tokens,
    hasAccountCopy: async () => hasCopy,
    recover,
    onSessionLost,
  });
  const created = () => fake.requests.filter((r) => r.url.endsWith('/accounts/anonymous'));
  return { fake, tokens, gate, recover, onSessionLost, created, calls };
}

describe('SessionGate (RNF02, ADR-007, #168)', () => {
  describe('createAccount (onboarding "Começar" only)', () => {
    it('creates exactly one anonymous account even when asked concurrently', async () => {
      const { tokens, gate, created, recover } = setup();

      await Promise.all([gate.createAccount(), gate.createAccount()]);

      expect(created()).toHaveLength(1);
      expect(tokens.current).toEqual(tokenPair('anon'));
      expect(recover).not.toHaveBeenCalled();
    });

    it('keeps an existing session untouched', async () => {
      const { gate, created } = setup({ tokens: createFakeTokenStore(tokenPair('existing')) });

      await gate.createAccount();

      expect(created()).toHaveLength(0);
    });

    it('finishes the restart before creating the next account when the session was lost', async () => {
      const tokens = createFakeTokenStore(null, { lost: true });
      const { gate, created, recover } = setup({ tokens, hasCopy: true });
      recover.mockImplementation(async () => {
        expect(created()).toHaveLength(0);
      });

      await gate.createAccount();

      expect(recover).toHaveBeenCalledTimes(1);
      expect(created()).toHaveLength(1);
      expect(tokens.lost).toBe(false);
    });

    it('treats a legacy device (no tokens, local copy left behind) as lost too', async () => {
      const { gate, recover, created } = setup({ hasCopy: true });

      await gate.createAccount();

      expect(recover).toHaveBeenCalledTimes(1);
      expect(created()).toHaveLength(1);
    });
  });

  describe('requireSession (everything outside onboarding)', () => {
    it('passes when a session exists', async () => {
      const { gate, onSessionLost } = setup({ tokens: createFakeTokenStore(tokenPair('1')) });

      await expect(gate.requireSession()).resolves.toBeUndefined();
      expect(onSessionLost).not.toHaveBeenCalled();
    });

    it('never creates an account on first use; it is not a lost session either', async () => {
      const { gate, created, onSessionLost } = setup();

      const error = await gate.requireSession().catch((e: unknown) => e);

      expect(error).toBeInstanceOf(SessionExpiredError);
      expect(error).not.toBeInstanceOf(SessionLostError);
      expect(created()).toHaveLength(0);
      expect(onSessionLost).not.toHaveBeenCalled();
    });

    it('reports a session marked lost and starts the restart', async () => {
      const { gate, created, onSessionLost } = setup({
        tokens: createFakeTokenStore(null, { lost: true }),
        hasCopy: true,
      });

      await expect(gate.requireSession()).rejects.toBeInstanceOf(SessionLostError);
      expect(onSessionLost).toHaveBeenCalledTimes(1);
      expect(created()).toHaveLength(0);
    });

    it('reports the legacy state (no tokens but a local copy) as lost', async () => {
      const { gate, onSessionLost } = setup({ hasCopy: true });

      await expect(gate.requireSession()).rejects.toBeInstanceOf(SessionLostError);
      expect(onSessionLost).toHaveBeenCalledTimes(1);
    });
  });
});
