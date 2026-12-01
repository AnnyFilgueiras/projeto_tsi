import { POT_COPY } from '../../../shared/ui';
import type { ReminderMoment } from '../domain/reminder-scheduler';

// Microcopy of the Reminders screen (ux-onda1b §2.2–§2.3, 09-lembretes.html).
export const REMINDERS_COPY = {
  title: 'Lembretes',
  toggle: 'Lembrar dos pratos do Plano',
  denied: 'Os lembretes não vão aparecer como notificação.',
  openSettings: 'Abrir configurações',
  when: 'Quando avisar',
  moments: {
    on_day: 'No dia',
    day_before: 'Na véspera',
    two_days_before: '2 dias antes',
  } satisfies Record<ReminderMoment, string>,
  lastMomentHint: 'Marque outro antes de desmarcar este',
  time: 'Horário',
  timeLabel: (time: string) => `Horário, ${time}`,
  save: 'Salvar',
  saving: 'Salvando…',
  retry: 'Tentar novamente',
  saved: 'Lembretes salvos.',
  turnedOff: 'Lembretes desligados.',
  burnt: POT_COPY.burntOverline,
  errors: {
    offline: 'Sem conexão. Nada foi alterado.',
    failed: 'Não deu para salvar. Tente novamente.',
  },
  loading: 'Carregando lembretes',
  discardTitle: 'Descartar alterações?',
  discard: 'Descartar',
  keepEditing: 'Continuar editando',
} as const;
