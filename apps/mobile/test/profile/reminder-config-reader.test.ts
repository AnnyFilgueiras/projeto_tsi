import { LOCAL_MIGRATIONS } from '../../src/core/local-db/migrations';
import { runMigrations } from '../../src/core/local-db/migrator';
import {
  createReminderConfigReader,
  DEFAULT_REMINDER_CONFIG,
} from '../../src/features/profile/data/reminder-config-reader';
import { createFakeLocalDatabase, type FakeLocalDatabase } from '../support/fake-local-database';

describe('ReminderConfigReader (profile_local.reminders)', () => {
  let db: FakeLocalDatabase;

  beforeEach(async () => {
    db = createFakeLocalDatabase();
    await runMigrations(db, LOCAL_MIGRATIONS);
  });

  afterEach(() => db.close());

  async function storeReminders(value: string | null): Promise<void> {
    await db.execute('INSERT INTO profile_local (id, reminders) VALUES (1, ?)', [value]);
  }

  it('falls back to the contract defaults, turned off, before the first download set', async () => {
    await expect(createReminderConfigReader(db).read()).resolves.toEqual({
      active: false,
      types: ['preparation'],
      frequency: ['on_day'],
      time: '09:00',
    });
  });

  it('falls back to the defaults when the profile has no reminders yet', async () => {
    await storeReminders(null);

    await expect(createReminderConfigReader(db).read()).resolves.toEqual(DEFAULT_REMINDER_CONFIG);
  });

  it('reads the reminders the download set stored', async () => {
    const stored = {
      active: true,
      types: ['preparation', 'purchase'],
      frequency: ['on_day', 'day_before'],
      time: '18:30',
    };
    await storeReminders(JSON.stringify(stored));

    await expect(createReminderConfigReader(db).read()).resolves.toEqual(stored);
  });

  it.each([
    ['not JSON', '{'],
    ['a wrong shape', JSON.stringify({ active: 'yes', types: [], frequency: [], time: '09:00' })],
    ['an unknown moment', JSON.stringify({ ...DEFAULT_REMINDER_CONFIG, frequency: ['weekly'] })],
  ])('falls back to the defaults (off) when the stored value is %s', async (_case, value) => {
    await storeReminders(value);

    await expect(createReminderConfigReader(db).read()).resolves.toEqual(DEFAULT_REMINDER_CONFIG);
  });
});
