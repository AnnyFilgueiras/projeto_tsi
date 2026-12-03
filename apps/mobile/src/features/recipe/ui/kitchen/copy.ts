// Kitchen copy, deliberately shorter than ux-onda1a §6 (user request: less text, no technical
// details such as downloads or sync times). Layout and wording follow 05-cozinha.html (UX-02C).
// Allergen texts are NOT here: they live in shared/ui/allergen/copy.ts and are never rewritten by
// screens (A06).
export const KITCHEN_COPY = {
  overline: 'SUAS PANELAS',
  title: 'Cozinha',
  loading: 'Carregando a cozinha',
  segments: 'Seção da cozinha',
  cookingSegment: 'Em preparo',
  candidatesSegment: 'Candidatas',
  noCooking: 'Nada em preparo.',
  noCandidates: 'Nenhuma candidata.',
  step: (current: number, total: number) => `Passo ${current} de ${total}`,
  /** The cooking card reads as one item; the fail-closed title is appended when there is one. */
  cookingA11y: (name: string, current: number, total: number) =>
    `${name}, passo ${current} de ${total}`,
  resume: 'Continuar',
  finish: 'Concluir',
  minutes: (minutes: number) => `${minutes} min`,
  minutesA11y: (minutes: number) => `${minutes} minutos`,
  cook: 'Cozinhar',
  retryCook: 'Tentar novamente',
  downloading: 'Baixando…',
  downloadingA11y: (name: string) => `Baixando ${name}`,
  /** Visible label plus the dish, so the button stands alone in a screen reader list. */
  withDish: (label: string, name: string) => `${label} ${name}`,
  openRecipeA11y: (meta: string) => `Ver receita de ${meta}`,
  opening: 'Abrindo a receita',
  cookOffline: 'Sem conexão. Tente de novo.',
  cookFailed: 'Não deu para baixar. Tente de novo.',
  cookNotFound: 'Este prato não está mais disponível.',
  emptyOverline: 'PANELA VAZIA',
  emptyTitle: 'Nenhum prato ainda',
  emptyMessage: 'Aprove pratos em Descobrir.',
  goToDiscover: 'Descobrir pratos',
  failedTitle: 'Não deu para abrir sua cozinha',
  failedMessage: 'Tente de novo.',
  retry: 'Tentar novamente',
  swapOverline: 'PANELA NOVA',
  swapTitle: 'Abrindo a cozinha',
  swapMessage: 'Trocando a panela…',
  swapBusy: 'Abrindo…',
} as const;
