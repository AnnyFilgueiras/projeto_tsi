import { ALLERGEN_CODES } from '@panelada/allergen-rules/rules';
import { formatReminderNotification } from '../../src/features/reminders/domain/reminder-notification-text';
import type {
  ReminderOffsetDays,
  ScheduledReminder,
} from '../../src/features/reminders/domain/reminder-scheduler';
import { ALLERGEN_LABELS } from '../../src/shared/ui/allergen/labels';

function reminder(
  ...entries: readonly (readonly [
    itemId: string,
    dishName: string,
    offsetDays: ReminderOffsetDays,
  ])[]
): ScheduledReminder {
  return {
    fireAt: new Date('2026-12-01T12:00:00.000Z'),
    type: 'preparation',
    entries: entries.map(([itemId, dishName, offsetDays]) => ({
      itemId,
      dishName,
      prepDate: '2026-12-01',
      offsetDays,
    })),
  };
}

describe('formatReminderNotification (ux-onda1b §3, A05)', () => {
  it('names the single dish of the day', () => {
    expect(formatReminderNotification(reminder(['a', 'Moqueca Baiana de Peixe', 0]))).toEqual({
      title: 'Prato do Plano',
      body: 'Hoje: Moqueca Baiana de Peixe',
    });
  });

  it('joins dishes of the same day with commas, since catalog names already use "e"', () => {
    expect(
      formatReminderNotification(
        reminder(['a', 'Moqueca Baiana de Peixe', 0], ['b', 'Yakisoba de Legumes e Tofu', 0]),
      ),
    ).toEqual({
      title: '2 pratos do Plano',
      body: 'Hoje: Moqueca Baiana de Peixe, Yakisoba de Legumes e Tofu',
    });
  });

  it('separates different days with "·", nearest first', () => {
    expect(
      formatReminderNotification(
        reminder(
          ['c', 'Feijoada Vegana', 2],
          ['b', 'Yakisoba de Legumes e Tofu', 1],
          ['a', 'Moqueca Baiana de Peixe', 0],
        ),
      ),
    ).toEqual({
      title: '3 pratos do Plano',
      body: 'Hoje: Moqueca Baiana de Peixe · Amanhã: Yakisoba de Legumes e Tofu · Em 2 dias: Feijoada Vegana',
    });
  });

  it('keeps the scheduler order within one day', () => {
    expect(
      formatReminderNotification(
        reminder(['a', 'Yakisoba de Legumes e Tofu', 1], ['b', 'Escondidinho de Mandioca', 1]),
      ).body,
    ).toBe('Amanhã: Yakisoba de Legumes e Tofu, Escondidinho de Mandioca');
  });

  it('adds nothing but the relative day and count around the dish names (A05)', () => {
    // Catalog names may legitimately contain an allergen word ("Peixe"), so the check runs on the
    // text the formatter adds, with the dish names removed.
    const names = ['Moqueca Baiana de Peixe', 'Yakisoba de Legumes e Tofu', 'Bolo de Cenoura'];
    const { title, body } = formatReminderNotification(
      reminder(['a', names[0]!, 0], ['b', names[1]!, 1], ['c', names[2]!, 2]),
    );
    const added = names
      .reduce((text, name) => text.replace(name, ''), `${title}\n${body}`)
      .toLowerCase();
    expect(added).toBe('3 pratos do plano\nhoje:  · amanhã:  · em 2 dias: ');
    for (const code of ALLERGEN_CODES) {
      expect(added).not.toContain(code.replace(/_/g, ' '));
      expect(added).not.toContain(ALLERGEN_LABELS[code].label.toLowerCase());
    }
  });
});
