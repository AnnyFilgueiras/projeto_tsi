import { formatReminderSummary } from '../../src/features/reminders/domain/reminder-summary';

const on = (frequency: ('on_day' | 'day_before' | 'two_days_before')[], time = '09:00') => ({
  active: true,
  frequency,
  time,
});

describe('formatReminderSummary (ux-onda1b §2.1)', () => {
  it('reads "Desligados" when reminders are off, whatever was chosen before', () => {
    expect(formatReminderSummary({ active: false, frequency: ['day_before'], time: '07:30' })).toBe(
      'Desligados',
    );
  });

  it('names a single moment with the time', () => {
    expect(formatReminderSummary(on(['on_day']))).toBe('No dia, 09:00');
    expect(formatReminderSummary(on(['day_before'], '07:30'))).toBe('Na véspera, 07:30');
    expect(formatReminderSummary(on(['two_days_before']))).toBe('2 dias antes, 09:00');
  });

  it('joins two moments nearest first, whatever the stored order', () => {
    expect(formatReminderSummary(on(['day_before', 'on_day']))).toBe('No dia e na véspera, 09:00');
    expect(formatReminderSummary(on(['two_days_before', 'day_before']))).toBe(
      'Na véspera e 2 dias antes, 09:00',
    );
  });

  it('counts three moments instead of listing them', () => {
    expect(formatReminderSummary(on(['on_day', 'day_before', 'two_days_before']))).toBe(
      '3 avisos, 09:00',
    );
  });
});
