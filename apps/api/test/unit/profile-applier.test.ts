import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { OperationApplierRegistry } from '../../src/cross-cutting/sync/index.js';
import { createProfileAppliers } from '../../src/modules/profile/internal/applier.js';
import {
  ProfileService,
  type ProfileStore,
  type StoredUserRestriction,
} from '../../src/modules/profile/internal/service.js';
import {
  DEFAULT_PROFILE_REMINDERS,
  type ProfileRemindersDto,
} from '../../src/modules/profile/public/profile-query.js';
import type { Tx } from '../../src/shared/tx.js';
import {
  AesGcmFieldCipher,
  InMemoryKeyProvider,
} from '../../src/support/field-encryption/index.js';

const FAKE_TX = {} as Tx;

class InMemoryProfileStore implements ProfileStore {
  readonly users = new Map<
    string,
    { culinaryPreferences: readonly string[]; reminders: ProfileRemindersDto }
  >();
  readonly restrictions = new Map<string, StoredUserRestriction[]>();

  async createProfile(accountId: string, _tx: Tx): Promise<void> {
    if (!this.users.has(accountId)) {
      this.users.set(accountId, {
        culinaryPreferences: [],
        reminders: {
          active: DEFAULT_PROFILE_REMINDERS.active,
          types: [...DEFAULT_PROFILE_REMINDERS.types],
          frequency: [...DEFAULT_PROFILE_REMINDERS.frequency],
          time: DEFAULT_PROFILE_REMINDERS.time,
        },
      });
    }
  }

  async deleteData(accountId: string, _tx: Tx): Promise<void> {
    this.restrictions.delete(accountId);
    this.users.delete(accountId);
  }

  async lockUserForUpdate(accountId: string, _tx: Tx): Promise<boolean> {
    return this.users.has(accountId);
  }

  async updatePreferences(accountId: string, cuisineIds: readonly string[]): Promise<boolean> {
    const existing = this.users.get(accountId);
    if (!existing) {
      return false;
    }
    this.users.set(accountId, {
      ...existing,
      culinaryPreferences: [...cuisineIds],
    });
    return true;
  }

  async updateReminders(
    accountId: string,
    reminders: ProfileRemindersDto,
    _updatedAt: Date,
    _tx: Tx,
  ): Promise<boolean> {
    const existing = this.users.get(accountId);
    if (!existing) {
      return false;
    }
    this.users.set(accountId, {
      ...existing,
      reminders: {
        active: reminders.active,
        types: [...reminders.types],
        frequency: [...reminders.frequency],
        time: reminders.time,
      },
    });
    return true;
  }

  async getPreferences(accountId: string): Promise<readonly string[]> {
    return this.users.get(accountId)?.culinaryPreferences ?? [];
  }

  async getProfileSummary(accountId: string) {
    const user = this.users.get(accountId);
    return {
      culinaryPreferences: user?.culinaryPreferences ?? [],
      reminders: user?.reminders ?? DEFAULT_PROFILE_REMINDERS,
    };
  }

  async listRestrictionTypes() {
    return [];
  }

  async listRestrictions(accountId: string, _tx?: Tx): Promise<readonly StoredUserRestriction[]> {
    return [...(this.restrictions.get(accountId) ?? [])];
  }

  async insertRestriction(record: StoredUserRestriction, _tx: Tx): Promise<void> {
    const list = this.restrictions.get(record.userId) ?? [];
    list.push({ ...record });
    this.restrictions.set(record.userId, list);
  }

  async updateRestriction(record: StoredUserRestriction, _tx: Tx): Promise<void> {
    const list = this.restrictions.get(record.userId) ?? [];
    const index = list.findIndex((item) => item.id === record.id);
    if (index >= 0) {
      list[index] = { ...record };
    }
  }

  async deleteRestrictionsByIds(
    accountId: string,
    restrictionIds: readonly string[],
    _tx: Tx,
  ): Promise<void> {
    const toDelete = new Set(restrictionIds);
    const remaining = (this.restrictions.get(accountId) ?? []).filter(
      (item) => !toDelete.has(item.id),
    );
    this.restrictions.set(accountId, remaining);
  }
}

describe('ProfileApplier and ProfileService (RN09, A05, ADR-006)', () => {
  function setup() {
    const store = new InMemoryProfileStore();
    const cipher = new AesGcmFieldCipher(
      new InMemoryKeyProvider({ currentVersion: 1, keys: { 1: randomBytes(32) } }),
    );
    const service = new ProfileService({ store, cipher });
    const appliers = createProfileAppliers(service);
    const [registerApplier, revokeApplier] = appliers;
    const remindersApplier = appliers.find((item) => item.operationType === 'reminders.set');
    return { store, service, appliers, registerApplier, revokeApplier, remindersApplier };
  }

  it('RN09 / A05: encrypts valid ANVISA/lactose restrictions with consentAt, avoids plaintext storage, and physically deletes on revoke', async () => {
    const { store, service, registerApplier, revokeApplier } = setup();
    const accountId = '11111111-1111-4111-8111-111111111111';
    await service.createProfile(accountId, FAKE_TX);

    const registerResult = await registerApplier.apply(
      {
        opId: '22222222-2222-4222-8222-222222222222',
        type: 'restriction.register',
        createdAt: '2026-11-21T12:00:00.000Z',
        payload: {
          restrictionType: 'amendoim',
          consentAt: '2026-11-21T12:00:00.000Z',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(registerResult).toEqual({ status: 'confirmed' });
    const stored = store.restrictions.get(accountId) ?? [];
    expect(stored).toHaveLength(1);
    expect(stored[0]?.encryptedType).not.toContain('amendoim');
    expect(await service.getActiveRestrictionCodes(accountId)).toEqual(['amendoim']);

    const revokeResult = await revokeApplier.apply(
      {
        opId: '33333333-3333-4333-8333-333333333333',
        type: 'restriction.revoke',
        createdAt: '2026-11-21T12:05:00.000Z',
        payload: { restrictionType: 'amendoim' },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(revokeResult).toEqual({ status: 'confirmed' });
    expect(store.restrictions.get(accountId) ?? []).toHaveLength(0);
    expect(await service.getActiveRestrictionCodes(accountId)).toEqual([]);

    // Revoking an already absent restriction stays idempotent (sequencia-uc08.md).
    const repeatRevoke = await revokeApplier.apply(
      {
        opId: '44444444-4444-4444-8444-444444444444',
        type: 'restriction.revoke',
        createdAt: '2026-11-21T12:06:00.000Z',
        payload: { restrictionType: 'amendoim' },
      },
      { accountId, tx: FAKE_TX },
    );
    expect(repeatRevoke).toEqual({ status: 'confirmed' });
  });

  it('RN09 / A13: rejects unknown allergen codes and missing consentAt without echoing sensitive values', async () => {
    const { service, registerApplier } = setup();
    const accountId = '55555555-5555-4555-8555-555555555555';
    await service.createProfile(accountId, FAKE_TX);

    const invalidCode = await registerApplier.apply(
      {
        opId: '66666666-6666-4666-8666-666666666666',
        type: 'restriction.register',
        createdAt: '2026-11-21T12:00:00.000Z',
        payload: {
          restrictionType: 'alergia_livre_invalida',
          consentAt: '2026-11-21T12:00:00.000Z',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(invalidCode.status).toBe('rejected');
    expect(invalidCode.error?.status).toBe(422);
    expect(JSON.stringify(invalidCode)).not.toContain('alergia_livre_invalida');

    const missingConsent = await registerApplier.apply(
      {
        opId: '77777777-7777-4777-8777-777777777777',
        type: 'restriction.register',
        createdAt: '2026-11-21T12:00:00.000Z',
        payload: {
          restrictionType: 'amendoim',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(missingConsent.status).toBe('rejected');
    expect(missingConsent.error?.status).toBe(422);
    expect(JSON.stringify(missingConsent)).not.toContain('amendoim');
  });

  it('returns per-item rejected result instead of throwing when profile does not exist', async () => {
    const { registerApplier } = setup();
    const result = await registerApplier.apply(
      {
        opId: '88888888-8888-4888-8888-888888888888',
        type: 'restriction.register',
        createdAt: '2026-11-21T12:00:00.000Z',
        payload: {
          restrictionType: 'amendoim',
          consentAt: '2026-11-21T12:00:00.000Z',
        },
      },
      { accountId: '99999999-9999-4999-8999-999999999999', tx: FAKE_TX },
    );

    expect(result).toMatchObject({
      status: 'rejected',
      error: { type: 'not-found', status: 404 },
    });
  });

  it('A06 / A13 (D3): fails closed with explicit error without leaking sensitive values when persisted restriction decrypts outside ALLERGEN_CODES', async () => {
    const store = new InMemoryProfileStore();
    const cipher = new AesGcmFieldCipher(
      new InMemoryKeyProvider({ currentVersion: 1, keys: { 1: randomBytes(32) } }),
    );
    const service = new ProfileService({ store, cipher });
    const accountId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await service.createProfile(accountId, FAKE_TX);

    const corruptedCode = 'alergia_corrompida_fora_do_vocabulario';
    const encrypted = await cipher.encrypt(corruptedCode, accountId);
    await store.insertRestriction(
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        userId: accountId,
        encryptedType: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        consentAt: new Date('2026-11-23T10:00:00.000Z'),
        createdAt: new Date('2026-11-23T10:00:00.000Z'),
      },
      FAKE_TX,
    );

    let thrown: unknown;
    try {
      await service.getActiveRestrictionCodes(accountId);
    } catch (error: unknown) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(Error);
    const message = thrown instanceof Error ? thrown.message : String(thrown);
    expect(message).not.toContain(corruptedCode);
    expect(message).not.toContain(accountId);
  });

  it('US08 / RN13 / ADR-009: returns default reminders for a new account and replaces all four fields on valid reminders.set with deduplicated types', async () => {
    const { service, remindersApplier } = setup();
    const accountId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await service.createProfile(accountId, FAKE_TX);

    expect(await service.getProfileSummary(accountId)).toEqual({
      culinaryPreferences: [],
      reminders: {
        active: false,
        types: ['preparation'],
        frequency: ['on_day'],
        time: '09:00',
      },
    });

    expect(remindersApplier).toBeDefined();
    const result = await remindersApplier!.apply(
      {
        opId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        type: 'reminders.set',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: {
          active: true,
          types: ['purchase', 'preparation', 'purchase'],
          frequency: ['day_before', 'on_day'],
          time: '18:30',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(result).toEqual({ status: 'confirmed' });
    expect(await service.getProfileSummary(accountId)).toEqual({
      culinaryPreferences: [],
      reminders: {
        active: true,
        types: ['purchase', 'preparation'],
        frequency: ['day_before', 'on_day'],
        time: '18:30',
      },
    });
  });

  it('RN13 / ADR-009: keeps types, frequency, and time saved when active is false and preserves explicit empty types', async () => {
    const { service, remindersApplier } = setup();
    const accountId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    await service.createProfile(accountId, FAKE_TX);

    await remindersApplier!.apply(
      {
        opId: '10101010-1010-4010-8010-101010101010',
        type: 'reminders.set',
        createdAt: '2026-11-29T12:00:00.000Z',
        payload: {
          active: false,
          types: ['purchase', 'preparation'],
          frequency: ['two_days_before', 'on_day'],
          time: '07:45',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(await service.getProfileSummary(accountId)).toEqual({
      culinaryPreferences: [],
      reminders: {
        active: false,
        types: ['purchase', 'preparation'],
        frequency: ['two_days_before', 'on_day'],
        time: '07:45',
      },
    });

    await remindersApplier!.apply(
      {
        opId: '20202020-2020-4020-8020-202020202020',
        type: 'reminders.set',
        createdAt: '2026-11-29T12:05:00.000Z',
        payload: {
          active: false,
          types: [],
          frequency: ['on_day'],
          time: '20:00',
        },
      },
      { accountId, tx: FAKE_TX },
    );

    expect(await service.getProfileSummary(accountId)).toEqual({
      culinaryPreferences: [],
      reminders: {
        active: false,
        types: [],
        frequency: ['on_day'],
        time: '20:00',
      },
    });
  });

  it('US08 / RNF07 / A13: rejects empty, unknown, or duplicate frequency and malformed HH:MM time with business-rule without mutating stored reminders', async () => {
    const { service, remindersApplier } = setup();
    const accountId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    await service.createProfile(accountId, FAKE_TX);

    const invalidPayloads: readonly unknown[] = [
      { active: true, types: ['preparation'], frequency: [], time: '09:00' },
      { active: true, types: ['preparation'], frequency: ['weekly'], time: '09:00' },
      { active: true, types: ['preparation'], frequency: ['on_day', 'on_day'], time: '09:00' },
      { active: true, types: ['preparation'], frequency: ['on_day'], time: '24:00' },
      { active: true, types: ['preparation'], frequency: ['on_day'], time: '9:00' },
      { active: true, types: ['preparation'], frequency: ['on_day'], time: '12:60' },
      { active: true, types: ['invalid_type'], frequency: ['on_day'], time: '09:00' },
      {
        active: true,
        types: ['preparation'],
        frequency: ['on_day'],
        time: '09:00',
        unexpectedField: 'secret_probe_value',
      },
    ];

    for (const [index, payload] of invalidPayloads.entries()) {
      const outcome = await remindersApplier!.apply(
        {
          opId: `30303030-3030-4030-8030-30303030300${index}`,
          type: 'reminders.set',
          createdAt: '2026-11-29T12:10:00.000Z',
          payload,
        },
        { accountId, tx: FAKE_TX },
      );

      expect(outcome).toMatchObject({
        status: 'rejected',
        error: { type: 'business-rule', status: 422 },
      });
      expect(JSON.stringify(outcome)).not.toContain('secret_probe_value');
      expect(JSON.stringify(outcome)).not.toContain('weekly');
    }

    // Stored reminders remain untouched at default values.
    expect(await service.getProfileSummary(accountId)).toEqual({
      culinaryPreferences: [],
      reminders: DEFAULT_PROFILE_REMINDERS,
    });

    // Missing profile returns per-item not-found rejection rather than aborting batch.
    const missingProfileResult = await remindersApplier!.apply(
      {
        opId: '40404040-4040-4040-8040-404040404040',
        type: 'reminders.set',
        createdAt: '2026-11-29T12:15:00.000Z',
        payload: {
          active: true,
          types: ['preparation'],
          frequency: ['on_day'],
          time: '09:00',
        },
      },
      { accountId: '99999999-0000-4000-8000-999999999999', tx: FAKE_TX },
    );
    expect(missingProfileResult).toMatchObject({
      status: 'rejected',
      error: { type: 'not-found', status: 404 },
    });
  });

  it('P01: registers reminders.set without requiring all 8 operation types at boot (requireAllTypes defaults to false)', () => {
    const { appliers } = setup();
    const registry = new OperationApplierRegistry(appliers);

    expect(registry.get('reminders.set')).toBeDefined();
    expect(registry.get('restriction.register')).toBeDefined();
    expect(registry.get('restriction.revoke')).toBeDefined();
    expect(registry.get('list.mark_item')).toBeUndefined();
  });
});
