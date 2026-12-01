import { POT_COPY } from '../../../../shared/ui';
import type { StepError } from './step-error';

/** pt-BR text of the three onboarding steps (UX-02 prototypes 01–03, trimmed to essentials). */
export const ONBOARDING_COPY = {
  stepOf: (step: number, total: number) => `Passo ${step} de ${total}`,
  back: 'Voltar',
  retry: 'Tentar novamente',
  saving: 'Salvando…',
  burnt: POT_COPY.burntOverline,

  welcome: {
    brand: 'PANELADA',
    title: 'Cozinhe o mundo, um prato por vez',
    start: 'Começar',
    note: 'Sem cadastro nem senha.',
    sessionEnded: 'Sua sessão terminou. Vamos configurar de novo.',
    loading: 'Preparando sua cozinha…',
    swapping: 'Trocando a panela…',
    announceLoading: 'Preparando sua cozinha',
    announceRetry: 'Tentando de novo',
    errors: {
      offline: {
        title: 'Sem conexão por aqui',
        detail: 'Precisamos de internet neste primeiro acesso. Confira o Wi-Fi ou os dados móveis.',
        announce: 'Sem conexão. Precisamos de internet neste primeiro acesso.',
      },
      failed: {
        title: 'Não deu para preparar sua cozinha',
        detail: 'Tente de novo em alguns instantes.',
        announce: 'Não deu para preparar sua cozinha. Tente de novo.',
      },
    } satisfies Record<StepError, { title: string; detail: string; announce: string }>,
  },

  restrictions: {
    title: 'O que fica fora da sua panela?',
    search: 'Buscar alérgeno ou intolerância',
    noResults: 'Nenhum alérgeno com esse nome.',
    noneHint: 'Marque o que você não pode comer, ou',
    none: 'Não tenho restrições',
    save: 'Salvar e continuar',
    out: 'FORA DA PANELA',
    savingHead: 'SALVANDO',
    announceSaving: 'Salvando',
    missingHead: 'FALTA UM PASSO',
    missingBody: 'Marque o consentimento para salvar.',
    count: (n: number) => (n === 1 ? '1 item fora da panela' : `${n} itens fora da panela`),
    saveLabel: (n: number) => `Salvar e continuar, ${n === 1 ? '1 item' : `${n} itens`}`,
    errors: {
      offline: 'Sem conexão. Sua seleção continua aqui.',
      failed: 'Não deu para salvar. Sua seleção continua aqui.',
    } satisfies Record<StepError, string>,
  },

  cuisines: {
    title: 'O que vai para a sua panela?',
    search: 'Buscar culinária ou país',
    noResults: 'Nenhuma culinária com esse nome.',
    loading: 'Carregando culinárias',
    loadingHead: 'PREPARANDO',
    loadingBody: 'Separando as culinárias…',
    noCatalog: 'As culinárias ainda estão chegando. Você pode escolher depois no Perfil.',
    continue: 'Continuar',
    emptyHead: 'PANELA VAZIA',
    emptyBody: 'Escolha quantas quiser.',
    inHead: 'NA PANELA',
    savingHead: 'SALVANDO',
    announceSaving: 'Salvando',
    all: 'Ver todas as sugestões',
    confirm: 'Ver sugestões',
    count: (n: number) => (n === 1 ? '1 culinária na panela' : `${n} culinárias na panela`),
    confirmLabel: (n: number) => `Ver sugestões, ${n === 1 ? '1 culinária' : `${n} culinárias`}`,
    errors: {
      offline: 'Sem conexão. Suas escolhas continuam aqui.',
      failed: 'Não deu para salvar. Suas escolhas continuam aqui.',
    } satisfies Record<StepError, string>,
  },
} as const;

/** "Lactose, Crustáceos e mais 2": the footer names the first picks and counts the rest. */
export function summarize(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' e ');
  return `${names.slice(0, 2).join(', ')} e mais ${names.length - 2}`;
}
