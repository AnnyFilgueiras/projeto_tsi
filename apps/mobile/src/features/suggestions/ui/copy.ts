import type { Difficulty } from '../domain/suggestion-round';
import type { CuriosityHint } from '../domain/pick-curiosity-hint';

// Discover copy from 04-descobrir.html (UX-02): the prototype wins on layout and microcopy, the
// ACESSIBILIDADE.md on what is read and announced. Allergen texts are NOT here: they live in
// shared/ui/allergen/copy.ts and are never rewritten by screens (A06).
export const DISCOVER_COPY = {
  overline: 'RODADA DE HOJE',
  title: 'Descobrir',
  loading: 'Carregando sugestões',
  discard: 'Descartar sugestão',
  discardAction: 'Descartar',
  approve: 'Quero cozinhar',
  openRecipe: 'Ver receita',
  openRecipeOf: (name: string) => `Ver receita de ${name}`,
  position: (position: number, total: number) => `${position} de ${total}`,
  positionA11y: (position: number, total: number) => `Sugestão ${position} de ${total}`,
  minutes: (minutes: number) => `${minutes} min`,
  minutesSpoken: (minutes: number) => `${minutes} minutos`,
  stampApprove: 'QUERO!',
  stampDiscard: 'AGORA NÃO',
  hintEvolution: 'Abre uma evolução misteriosa',
  hintFirstCuisine: 'Primeira receita ',
  approvedPill: 'Foi para Candidatas',
  approvedPillAction: 'Ver',
  discardedPill: 'Descartada',
  discardedPillAction: 'Desfazer',
  actionOffline: 'Sem conexão. Tente de novo.',
  actionFailed: 'Não deu para salvar. Tente de novo.',
  doneOverline: 'TUDO PROVADO',
  doneTitle: 'Rodada concluída',
  doneMessage: 'Novas sugestões na próxima visita.',
  goToKitchen: 'Ir para a Cozinha',
  adjustProfile: 'Ajustar perfil',
  offlineTitle: 'Sem conexão com a internet',
  offlineMessage: 'Suas receitas baixadas estão na Cozinha.',
  failedTitle: 'Não deu para buscar sugestões',
  failedMessage: 'Tente de novo em instantes.',
  retry: 'Tentar novamente',
  swapOverline: 'PANELA NOVA',
  swapTitle: 'Buscando sugestões',
  swapMessage: 'Trocando a panela…',
  swapBusy: 'Buscando…',
} as const;

export const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = {
  easy: 'Fácil',
  medium: 'Média',
  hard: 'Difícil',
};

/** The hint as one plain sentence: the badge label and the end of the card sentence. */
export function hintText(hint: CuriosityHint): string {
  return hint.kind === 'evolution'
    ? DISCOVER_COPY.hintEvolution
    : `${DISCOVER_COPY.hintFirstCuisine}${hint.cuisineName}`;
}
