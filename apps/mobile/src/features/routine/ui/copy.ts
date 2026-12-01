import {
  dayNumber,
  longDateLabel,
  shortDayLabel,
  spokenDateLabel,
} from '../domain/weekly-plan-model';

/** Exact PT-BR microcopy and accessibility strings from `docs/fase3/ux-onda1b.md` §1. */
export const PLAN_COPY = {
  stripLabel: 'Plano da semana',
  loadingLabel: 'Carregando o plano',
  loadError: 'Não deu para abrir o plano.',
  retry: 'Tentar novamente',

  emptyTitle: 'Planeje seus pratos',
  createButton: 'Criar plano',

  pendingLabel: 'Pendentes',
  pendingA11y: 'Pendentes: pratos de dias que já passaram',
  pendingSubtitle: 'Pratos de dias que já passaram.',

  dayHint: 'Abre o dia',
  todayTag: 'Hoje',
  tomorrowTag: 'Amanhã',
  nothingPlanned: 'Nada planejado.',
  cooked: 'Cozinhado',
  addDish: 'Adicionar prato',

  createTitle: 'Novo plano',
  durationLabel: 'Duração',
  weekOption: 'Semana',
  fortnightOption: 'Quinzena',
  startLabel: 'Começa',
  until: (endIso: string) => `Até ${longDateLabel(endIso).toLowerCase()}`,
  creating: 'Criando…',
  createdToast: 'Plano criado',
  overlapError: 'Já existe um plano nessas datas.',

  addTitle: 'Adicionar prato',
  candidateLabel: 'Candidata',
  dayLabel: 'Dia',
  addButton: 'Adicionar',
  adding: 'Adicionando…',
  addedToast: (dayRef: string) => `Adicionado para ${dayRef}`,
  allCandidatesInPlan: 'Todas as candidatas já estão no plano.',
  noCandidates: 'Nenhuma candidata. Aprove pratos em Descobrir.',
  inPlanSub: (prepDate: string, todayIso: string) =>
    `No plano · ${shortDayLabel(prepDate, todayIso)} ${dayNumber(prepDate)}`,
  inPlanA11y: (dishName: string, prepDate: string, todayIso: string) =>
    `${dishName}, no plano em ${spokenDateLabel(prepDate, todayIso).toLowerCase()}`,

  rescheduleTitle: 'Reagendar',
  newDayLabel: 'Novo dia',
  moveButton: 'Mover',
  moving: 'Movendo…',
  movedToast: (dayRef: string) => `Movido para ${dayRef}`,
  currentDaySuffix: ', dia atual',
  rescheduleAction: 'Reagendar',
  rescheduleA11y: (dishName: string) => `Reagendar ${dishName}`,

  removeAction: 'Remover',
  removeA11y: (dishName: string) => `Remover ${dishName}`,
  removeConfirmTitle: 'Tirar do plano?',
  cancelAction: 'Cancelar',
  removeConfirmA11y: (dishName: string) => `Remover ${dishName} do plano`,
  removing: 'Removendo…',
  removedToast: 'Removido do plano',

  offlineTitle: 'PANELA QUEIMADA',
  offlineMessage: 'Sem conexão. Nada mudou.',
  genericError: 'Não deu para salvar. Tente de novo.',
} as const;
