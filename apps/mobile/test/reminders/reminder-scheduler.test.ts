import type { components } from '../../src/core/network/openapi.generated';
import {
  MAX_REMINDERS_PER_DAY,
  REMINDER_WINDOW_DAYS,
  scheduleReminders,
  type ReminderConfig,
  type ReminderMoment,
  type ReminderOffsetDays,
  type ReminderRoutineItem,
  type ReminderType,
} from '../../src/features/reminders/domain/reminder-scheduler';

const BRT_OFFSET_MINUTES = -180;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value;
}

// Deterministic Mulberry32 PRNG for reproducible property tests (A07).
function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function formatUtcDay(dayNumber: number): string {
  return new Date(dayNumber * MS_PER_DAY).toISOString().slice(0, 10);
}

function localDayString(instant: Date, utcOffsetMinutes: number): string {
  return new Date(instant.getTime() + utcOffsetMinutes * MS_PER_MINUTE).toISOString().slice(0, 10);
}

function parseIsoDayNumber(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Math.floor(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / MS_PER_DAY);
}

function makePlannedItem(itemId: string, dishName: string, prepDate: string): ReminderRoutineItem {
  return { itemId, dishName, prepDate, status: 'planned' };
}

function makeConfig(overrides: Partial<ReminderConfig> = {}): ReminderConfig {
  return {
    active: true,
    types: ['preparation'],
    frequency: ['on_day'],
    time: '09:00',
    ...overrides,
  };
}

describe('scheduleReminders (US08, RN13, RNF07, A07, ADR-009)', () => {
  it('RN13 / A07: returns zero notifications across 60 simulated days when reminders are inactive', () => {
    const items: ReminderRoutineItem[] = Array.from({ length: 60 }, (_, dayIndex) => {
      const date = new Date(Date.UTC(2026, 10, 1 + dayIndex));
      const prepDate = date.toISOString().slice(0, 10);
      return makePlannedItem(`item-${dayIndex}`, `Dish ${dayIndex}`, prepDate);
    });
    const config = makeConfig({
      active: false,
      types: ['preparation', 'purchase'],
      frequency: ['on_day', 'day_before', 'two_days_before'],
    });

    for (let dayIndex = 0; dayIndex < 60; dayIndex += 1) {
      const now = new Date(Date.UTC(2026, 10, 1 + dayIndex, 10, 0)); // 07:00 BRT
      const scheduled = scheduleReminders({
        items,
        config,
        now,
        utcOffsetMinutes: BRT_OFFSET_MINUTES,
      });
      expect(scheduled).toEqual([]);
    }
  });

  it('RN13 / A07: returns zero notifications when preparation type is disabled', () => {
    const items = [makePlannedItem('item-1', 'Pad Thai', '2026-11-02')];
    const config = makeConfig({ types: ['purchase'] });

    const scheduled = scheduleReminders({
      items,
      config,
      now: new Date('2026-11-01T11:00:00.000Z'), // 08:00 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    expect(scheduled).toEqual([]);
  });

  it('US08: schedules an on_day preparation reminder at the configured local time', () => {
    const items = [makePlannedItem('item-1', 'Pad Thai', '2026-11-02')];

    const scheduled = scheduleReminders({
      items,
      config: makeConfig({ frequency: ['on_day'], time: '09:00' }),
      now: new Date('2026-11-01T11:00:00.000Z'), // 2026-11-01 08:00 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    expect(scheduled).toEqual([
      {
        fireAt: new Date('2026-11-02T12:00:00.000Z'), // 2026-11-02 09:00 BRT
        type: 'preparation',
        entries: [
          {
            itemId: 'item-1',
            dishName: 'Pad Thai',
            prepDate: '2026-11-02',
            offsetDays: 0,
          },
        ],
      },
    ]);
  });

  it('ignores completed routine items', () => {
    const items: ReminderRoutineItem[] = [
      makePlannedItem('planned-1', 'Pad Thai', '2026-11-02'),
      { itemId: 'done-1', dishName: 'Feijoada', prepDate: '2026-11-02', status: 'completed' },
    ];

    const scheduled = scheduleReminders({
      items,
      config: makeConfig(),
      now: new Date('2026-11-01T11:00:00.000Z'),
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]?.entries.map((entry) => entry.itemId)).toEqual(['planned-1']);
  });

  it('ADR-009: keeps today trigger strictly after now and discards at or before now', () => {
    const items = [makePlannedItem('today-1', 'Ceviche', '2026-11-01')];
    const config = makeConfig({ time: '09:00' });

    const before = scheduleReminders({
      items,
      config,
      now: new Date('2026-11-01T11:59:59.000Z'), // 08:59:59 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    const exact = scheduleReminders({
      items,
      config,
      now: new Date('2026-11-01T12:00:00.000Z'), // 09:00:00 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    const after = scheduleReminders({
      items,
      config,
      now: new Date('2026-11-01T12:00:01.000Z'), // 09:00:01 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    expect(before).toHaveLength(1);
    expect(before[0]?.fireAt).toEqual(new Date('2026-11-01T12:00:00.000Z'));
    expect(exact).toEqual([]);
    expect(after).toEqual([]);
  });

  it('handles extreme local times 00:00 and 23:59 across UTC midnight boundaries', () => {
    // 2026-11-02T01:30:00Z is 2026-11-01 22:30 in BRT (-180) and 2026-11-02 10:30 in JST (+540).
    const now = new Date('2026-11-02T01:30:00.000Z');

    const brtLateNight = scheduleReminders({
      items: [makePlannedItem('late-1', 'Tacos', '2026-11-01')],
      config: makeConfig({ time: '23:59' }),
      now,
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    expect(brtLateNight).toHaveLength(1);
    expect(brtLateNight[0]?.fireAt).toEqual(new Date('2026-11-02T02:59:00.000Z'));

    const brtMidnight = scheduleReminders({
      items: [makePlannedItem('midnight-1', 'Pho', '2026-11-02')],
      config: makeConfig({ time: '00:00' }),
      now,
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    expect(brtMidnight).toHaveLength(1);
    expect(brtMidnight[0]?.fireAt).toEqual(new Date('2026-11-02T03:00:00.000Z'));

    // In JST (+540), 2026-11-02 00:00 already passed (was 2026-11-01T15:00:00Z).
    const jstPastMidnight = scheduleReminders({
      items: [makePlannedItem('midnight-jst', 'Ramen', '2026-11-02')],
      config: makeConfig({ time: '00:00' }),
      now,
      utcOffsetMinutes: 540,
    });
    expect(jstPastMidnight).toEqual([]);
  });

  it('ADR-009: enforces the 14-day local horizon (includes today+14 at 23:59, excludes today+15 at 00:00)', () => {
    const items = [
      makePlannedItem('day-14', 'Curry', '2026-11-15'),
      makePlannedItem('day-15', 'Paella', '2026-11-16'),
    ];
    const now = new Date('2026-11-01T11:00:00.000Z'); // 2026-11-01 08:00 BRT

    const atEndOfDay = scheduleReminders({
      items,
      config: makeConfig({ time: '23:59' }),
      now,
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    expect(atEndOfDay.map((r) => r.entries[0]?.itemId)).toEqual(['day-14']);
    expect(atEndOfDay[0]?.fireAt).toEqual(new Date('2026-11-16T02:59:00.000Z'));

    const atStartOfDay = scheduleReminders({
      items,
      config: makeConfig({ time: '00:00' }),
      now,
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });
    expect(atStartOfDay.map((r) => r.entries[0]?.itemId)).toEqual(['day-14']);
  });

  it('RNF07 / ADR-009: groups multiple dishes landing on the same local day via different moments into a single notification', () => {
    // On 2026-11-05:
    // - dish-today (prepDate 2026-11-05) fires via on_day (offset 0)
    // - dish-tomorrow (prepDate 2026-11-06) fires via day_before (offset 1)
    // - dish-two-days (prepDate 2026-11-07) fires via two_days_before (offset 2)
    const items = [
      makePlannedItem('dish-two-days', 'Bibimbap', '2026-11-07'),
      makePlannedItem('dish-tomorrow', 'Shakshuka', '2026-11-06'),
      makePlannedItem('dish-today', 'Pad Thai', '2026-11-05'),
    ];

    const scheduled = scheduleReminders({
      items,
      config: makeConfig({
        frequency: ['two_days_before', 'day_before', 'on_day', 'on_day'],
        time: '09:00',
      }),
      now: new Date('2026-11-05T11:00:00.000Z'), // 2026-11-05 08:00 BRT
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    // Sorted chronologically: Nov 5, Nov 6, Nov 7 (1 notification per local day)
    expect(scheduled.map((item) => item.fireAt.toISOString())).toEqual([
      '2026-11-05T12:00:00.000Z',
      '2026-11-06T12:00:00.000Z',
      '2026-11-07T12:00:00.000Z',
    ]);

    expect(scheduled[0]).toEqual({
      fireAt: new Date('2026-11-05T12:00:00.000Z'),
      type: 'preparation',
      entries: [
        { itemId: 'dish-today', dishName: 'Pad Thai', prepDate: '2026-11-05', offsetDays: 0 },
        { itemId: 'dish-tomorrow', dishName: 'Shakshuka', prepDate: '2026-11-06', offsetDays: 1 },
        { itemId: 'dish-two-days', dishName: 'Bibimbap', prepDate: '2026-11-07', offsetDays: 2 },
      ],
    });
  });

  it('includes day_before and two_days_before triggers that fall on day +14 even when prepDate is beyond day +14', () => {
    // today = 2026-11-01, horizon end = 2026-11-15
    const items = [
      makePlannedItem('prep-15', 'Ramen', '2026-11-16'), // day_before -> 2026-11-15 (inside)
      makePlannedItem('prep-16', 'Tagine', '2026-11-17'), // two_days_before -> 2026-11-15 (inside)
      makePlannedItem('prep-17', 'Moussaka', '2026-11-18'), // two_days_before -> 2026-11-16 (outside)
    ];

    const scheduled = scheduleReminders({
      items,
      config: makeConfig({ frequency: ['day_before', 'two_days_before'], time: '09:00' }),
      now: new Date('2026-11-01T11:00:00.000Z'),
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    expect(scheduled).toEqual([
      {
        fireAt: new Date('2026-11-14T12:00:00.000Z'),
        type: 'preparation',
        entries: [{ itemId: 'prep-15', dishName: 'Ramen', prepDate: '2026-11-16', offsetDays: 2 }],
      },
      {
        fireAt: new Date('2026-11-15T12:00:00.000Z'),
        type: 'preparation',
        entries: [
          { itemId: 'prep-15', dishName: 'Ramen', prepDate: '2026-11-16', offsetDays: 1 },
          { itemId: 'prep-16', dishName: 'Tagine', prepDate: '2026-11-17', offsetDays: 2 },
        ],
      },
    ]);
  });

  it('handles month, year, and leap-year rollovers accurately', () => {
    // Non-leap year: 2026-03-01 minus 1/2 days -> Feb 28 / Feb 27
    const nonLeap = scheduleReminders({
      items: [makePlannedItem('mar-1', 'Goulash', '2026-03-01')],
      config: makeConfig({ frequency: ['two_days_before', 'day_before', 'on_day'], time: '09:00' }),
      now: new Date('2026-02-26T12:00:00.000Z'),
      utcOffsetMinutes: 0,
    });
    expect(nonLeap.map((r) => r.fireAt.toISOString())).toEqual([
      '2026-02-27T09:00:00.000Z',
      '2026-02-28T09:00:00.000Z',
      '2026-03-01T09:00:00.000Z',
    ]);

    // Leap year: 2028-03-01 minus 1/2 days -> Feb 29 / Feb 28
    const leap = scheduleReminders({
      items: [makePlannedItem('leap-mar-1', 'Goulash', '2028-03-01')],
      config: makeConfig({ frequency: ['two_days_before', 'day_before', 'on_day'], time: '09:00' }),
      now: new Date('2028-02-27T12:00:00.000Z'),
      utcOffsetMinutes: 0,
    });
    expect(leap.map((r) => r.fireAt.toISOString())).toEqual([
      '2028-02-28T09:00:00.000Z',
      '2028-02-29T09:00:00.000Z',
      '2028-03-01T09:00:00.000Z',
    ]);

    // Year rollover: 2027-01-01 minus 1/2 days -> 2026-12-31 / 2026-12-30
    const yearRollover = scheduleReminders({
      items: [makePlannedItem('new-year', 'Laksa', '2027-01-01')],
      config: makeConfig({ frequency: ['two_days_before', 'day_before', 'on_day'], time: '09:00' }),
      now: new Date('2026-12-29T12:00:00.000Z'),
      utcOffsetMinutes: 0,
    });
    expect(yearRollover.map((r) => r.fireAt.toISOString())).toEqual([
      '2026-12-30T09:00:00.000Z',
      '2026-12-31T09:00:00.000Z',
      '2027-01-01T09:00:00.000Z',
    ]);

    // Window crossing month boundary: Nov 30 + 14 days = Dec 14
    const monthWindow = scheduleReminders({
      items: [
        makePlannedItem('dec-14', 'Falafel', '2026-12-14'),
        makePlannedItem('dec-15', 'Biryani', '2026-12-15'),
      ],
      config: makeConfig({ frequency: ['on_day'], time: '09:00' }),
      now: new Date('2026-11-30T08:00:00.000Z'),
      utcOffsetMinutes: 0,
    });
    expect(monthWindow.map((r) => r.entries[0]?.itemId)).toEqual(['dec-14']);
  });

  it('does not mutate inputs, tolerates malformed data, and accepts OpenAPI RemindersPayload directly', () => {
    const openapiPayload: components['schemas']['RemindersPayload'] = {
      active: true,
      types: ['preparation'],
      frequency: ['on_day', 'day_before'],
      time: '09:00',
    };
    const frozenInput = deepFreeze({
      items: [
        makePlannedItem('valid-1', 'Tacos', '2026-11-05'),
        makePlannedItem('bad-date', 'Invalid', '2026-02-30'),
        makePlannedItem('bad-format', 'Invalid', '05/11/2026'),
      ],
      config: openapiPayload,
      now: new Date('2026-11-03T11:00:00.000Z'),
      utcOffsetMinutes: BRT_OFFSET_MINUTES,
    });

    const scheduled = scheduleReminders(frozenInput);
    expect(scheduled).toHaveLength(2);
    expect(scheduled.every((r) => r.entries.every((e) => e.itemId === 'valid-1'))).toBe(true);

    expect(
      scheduleReminders({
        items: [makePlannedItem('valid-1', 'Tacos', '2026-11-05')],
        config: makeConfig({ time: '24:00' }),
        now: new Date('2026-11-03T11:00:00.000Z'),
        utcOffsetMinutes: BRT_OFFSET_MINUTES,
      }),
    ).toEqual([]);

    expect(
      scheduleReminders({
        items: [makePlannedItem('valid-1', 'Tacos', '2026-11-05')],
        config: makeConfig({ frequency: [] }),
        now: new Date('2026-11-03T11:00:00.000Z'),
        utcOffsetMinutes: BRT_OFFSET_MINUTES,
      }),
    ).toEqual([]);

    expect(
      scheduleReminders({
        items: [makePlannedItem('valid-1', 'Tacos', '2026-11-05')],
        config: makeConfig(),
        now: new Date('invalid'),
        utcOffsetMinutes: BRT_OFFSET_MINUTES,
      }),
    ).toEqual([]);
  });

  it('A07 / RNF07 property test: never exceeds 2 notifications per local day or emits disabled types across 60 simulated days', () => {
    const rand = createPrng(0x50414e45); // fixed seed ('PANE')
    const baseDayNumber = parseIsoDayNumber('2026-11-01');
    const allTypes: readonly ReminderType[] = ['purchase', 'preparation'];
    const allMoments: readonly ReminderMoment[] = ['on_day', 'day_before', 'two_days_before'];
    const momentOffset: Record<ReminderMoment, ReminderOffsetDays> = {
      on_day: 0,
      day_before: 1,
      two_days_before: 2,
    };
    const candidateOffsets = [-720, -300, -180, 0, 60, 330, 540, 840];
    const candidateTimes = ['00:00', '06:30', '09:00', '12:15', '18:45', '23:59'];

    const SCENARIOS = 40;
    const SIMULATED_DAYS = 60;
    const violations: string[] = [];
    let totalScheduled = 0;
    let totalMultiEntryDays = 0;
    let inactiveCalls = 0;

    for (let scenario = 0; scenario < SCENARIOS; scenario += 1) {
      const utcOffsetMinutes = candidateOffsets[Math.floor(rand() * candidateOffsets.length)] ?? 0;
      const active = rand() < 0.8;
      const types = allTypes.filter(() => rand() < 0.65);
      const frequency = allMoments.filter(() => rand() < 0.65);
      const time = candidateTimes[Math.floor(rand() * candidateTimes.length)] ?? '09:00';
      const config: ReminderConfig = { active, types, frequency, time };

      const items: ReminderRoutineItem[] = [];
      let itemCounter = 0;
      for (let dayOffset = -2; dayOffset < SIMULATED_DAYS + 18; dayOffset += 1) {
        const dishesOnDay = Math.floor(rand() * 5); // 0..4 dishes on the same day
        const prepDate = formatUtcDay(baseDayNumber + dayOffset);
        for (let k = 0; k < dishesOnDay; k += 1) {
          itemCounter += 1;
          items.push({
            itemId: `s${scenario}-i${itemCounter}`,
            dishName: `Dish ${itemCounter}`,
            prepDate,
            status: rand() < 0.75 ? 'planned' : 'completed',
          });
        }
      }

      const itemById = new Map(items.map((item) => [item.itemId, item]));
      const allowedOffsets = new Set(frequency.map((moment) => momentOffset[moment]));
      const enabledTypes = new Set(types);

      for (let simDay = 0; simDay < SIMULATED_DAYS; simDay += 1) {
        const currentLocalDay = baseDayNumber + simDay;
        const localMinutes = Math.floor(rand() * 1440);
        const now = new Date(
          currentLocalDay * MS_PER_DAY + (localMinutes - utcOffsetMinutes) * MS_PER_MINUTE,
        );

        const scheduled = scheduleReminders({ items, config, now, utcOffsetMinutes });

        if (!active || !enabledTypes.has('preparation') || frequency.length === 0) {
          inactiveCalls += 1;
          if (scheduled.length !== 0) {
            violations.push(`s${scenario}/d${simDay}: expected 0 reminders when disabled`);
          }
          continue;
        }

        const countPerLocalDay = new Map<string, number>();
        const seenDayAndType = new Set<string>();
        let previousFireAtMs = -Infinity;

        for (const reminder of scheduled) {
          totalScheduled += 1;
          if (reminder.entries.length > 1) {
            totalMultiEntryDays += 1;
          }

          if (!enabledTypes.has(reminder.type)) {
            violations.push(`s${scenario}/d${simDay}: emitted disabled type ${reminder.type}`);
          }
          if (reminder.fireAt.getTime() <= now.getTime()) {
            violations.push(`s${scenario}/d${simDay}: fireAt not strictly after now`);
          }
          if (reminder.fireAt.getTime() < previousFireAtMs) {
            violations.push(`s${scenario}/d${simDay}: output not sorted chronologically`);
          }
          previousFireAtMs = reminder.fireAt.getTime();

          const fireLocalDate = localDayString(reminder.fireAt, utcOffsetMinutes);
          const fireDayNumber = parseIsoDayNumber(fireLocalDate);
          if (fireDayNumber > currentLocalDay + REMINDER_WINDOW_DAYS) {
            violations.push(
              `s${scenario}/d${simDay}: fireDate ${fireLocalDate} exceeds 14d window`,
            );
          }

          const dayCount = (countPerLocalDay.get(fireLocalDate) ?? 0) + 1;
          countPerLocalDay.set(fireLocalDate, dayCount);
          if (dayCount > MAX_REMINDERS_PER_DAY) {
            violations.push(`s${scenario}/d${simDay}: ${dayCount} reminders on ${fireLocalDate}`);
          }

          const dayTypeKey = `${fireLocalDate}:${reminder.type}`;
          if (seenDayAndType.has(dayTypeKey)) {
            violations.push(`s${scenario}/d${simDay}: duplicate (${dayTypeKey})`);
          }
          seenDayAndType.add(dayTypeKey);

          if (reminder.entries.length === 0) {
            violations.push(`s${scenario}/d${simDay}: empty entries on ${fireLocalDate}`);
          }
          const seenItemIds = new Set<string>();
          for (const entry of reminder.entries) {
            if (seenItemIds.has(entry.itemId)) {
              violations.push(`s${scenario}/d${simDay}: duplicate item ${entry.itemId}`);
            }
            seenItemIds.add(entry.itemId);

            const sourceItem = itemById.get(entry.itemId);
            if (!sourceItem || sourceItem.status !== 'planned') {
              violations.push(`s${scenario}/d${simDay}: non-planned item ${entry.itemId}`);
            }
            if (!allowedOffsets.has(entry.offsetDays)) {
              violations.push(`s${scenario}/d${simDay}: disallowed offset ${entry.offsetDays}`);
            }
            if (parseIsoDayNumber(entry.prepDate) - entry.offsetDays !== fireDayNumber) {
              violations.push(`s${scenario}/d${simDay}: date/offset mismatch for ${entry.itemId}`);
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
    expect(totalScheduled).toBeGreaterThan(0);
    expect(totalMultiEntryDays).toBeGreaterThan(0);
    expect(inactiveCalls).toBeGreaterThan(0);
  });
});
