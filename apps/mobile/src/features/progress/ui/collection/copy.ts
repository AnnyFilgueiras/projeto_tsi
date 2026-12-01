import { formatDate, formatStars } from '../../../../shared/format';

// Collection copy (§10, UX-02F 06-colecao.html), trimmed for a clean screen (user request,
// 25/11): no emoji, no sync line, one indicator per fact. Counts the bars already show live only
// in a11y labels.
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

export const COLLECTION_COPY = {
  overline: 'SEU CADERNO DE RECEITAS',
  title: 'Coleção',
  loading: 'Carregando a coleção',
  // Continents left the summary: they only matter to one badge, which shows its own "3 de 5".
  summaryDishes: (dishes: number) => ` ${plural(dishes, 'prato', 'pratos')} · `,
  summaryCuisines: (cuisines: number) => ` ${plural(cuisines, 'culinária', 'culinárias')}`,
  summaryA11y: (dishes: number, cuisines: number) =>
    `${dishes} ${plural(dishes, 'prato', 'pratos')}, ${cuisines} ${plural(cuisines, 'culinária', 'culinárias')}`,
  segments: 'Seção da coleção',
  cuisinesSegment: 'Culinárias',
  evolutionsSegment: 'Evoluções',
  badgesSegment: 'Badges',
  historySegment: 'Histórico',

  missing: (missing: number) => (missing === 1 ? 'Falta 1' : `Faltam ${missing}`),
  complete: 'Completa',
  cuisineA11y: (name: string, completed: number, total: number) =>
    `${name}, ${completed} de ${total} pratos`,
  dishDoneA11y: (name: string, stars: number) =>
    `${name}, concluído, nota ${formatStars(stars)} de 5`,
  dishPendingA11y: (name: string) => `${name}, ainda não preparado`,
  // #86 format C: an evolution stays nameless until its base dish is cooked.
  mysteryDish: 'Prato misterioso',
  mysteryDishA11y: 'Prato misterioso, ainda não revelado',

  singleChain: 'TRILHA DE EVOLUÇÃO',
  numberedChain: (index: number) => `TRILHA ${index}`,
  otherDishes: 'OUTROS PRATOS',
  level: (level: number) => `NÍVEL ${level}`,
  levelCount: (levels: number) => `${levels} níveis`,
  progressOf: (done: number, total: number) => `${done} de ${total}`,
  chainA11y: (title: string, done: number, total: number) =>
    `${title}: ${done} de ${total} níveis concluídos`,
  chainListA11y: (names: readonly string[]) => `Trilha de evolução: ${names.join(', depois ')}`,

  evolutionTitleA11y: (rootName: string, done: number, total: number) =>
    `Trilha ${rootName}, ${done} de ${total} níveis concluídos`,
  completed: 'Concluído',
  readyToCook: 'Pronto para cozinhar',
  notCooked: 'Ainda não preparado',
  nodeA11y: (level: number, name: string, status: string) =>
    `Nível ${level}, ${name}, ${status.toLowerCase()}`,
  // The trail already shows that the level above reveals this one, so the hint is only spoken.
  lockedA11y: (level: number, base: string) =>
    `Nível ${level}, prato misterioso, ainda não revelado. Conclua ${base} para revelar`,
  lockedDeepA11y: (level: number) =>
    `Nível ${level}, prato misterioso, ainda não revelado. Revele o prato acima primeiro`,

  earned: 'CONQUISTADOS',
  next: 'PRÓXIMOS MARCOS',
  medalA11y: (name: string, date: string | null) =>
    date ? `${name}, conquistado em ${date}` : `${name}, conquistado`,
  earnedOn: (date: string | null) => (date ? `CONQUISTADO EM ${date}` : 'CONQUISTADO'),
  milestone: (current: number, target: number) => `${current} de ${target}`,
  milestoneA11y: (name: string, current: number, target: number) =>
    `${name}, ${current} de ${target}`,

  date: (iso: string) => formatDate(new Date(iso)),
  // The history always shows one decimal ("4,0") so the number lines up next to the stars.
  score: (stars: number) => stars.toFixed(1).replace('.', ','),
  starsA11y: (stars: number) => `Nota ${formatStars(stars)} de 5`,
  historyA11y: (name: string, stars: number, date: string, touched: boolean) =>
    `${name}, nota ${stars.toFixed(1).replace('.', ',')} de 5, ${date}${touched ? ', toque pessoal' : ''}`,
  searchPlaceholder: 'Buscar prato',
  searchA11y: 'Buscar prato no histórico',
  noResults: 'Nenhum preparo encontrado.',
  unavailableDish: 'Prato indisponível',
  personalTouch: 'Toque pessoal',
  comment: 'Relato',
  changes: 'Alterações',
  seeRecipe: 'Ver receita',

  emptyOverline: 'PANELA VAZIA',
  // One sentence only: the spec's second line repeated the first (user request).
  emptyTitle: 'Sua coleção começa no primeiro prato avaliado.',
  goToDiscover: 'Descobrir pratos',
  goToKitchen: 'Ir para a Cozinha',
  failedTitle: 'Não deu para abrir sua coleção',
  failedMessage: 'Tente de novo.',
  retry: 'Tentar novamente',
  swapOverline: 'PANELA NOVA',
  swapTitle: 'Abrindo a coleção',
  swapMessage: 'Trocando a panela…',
  swapBusy: 'Abrindo…',
} as const;
