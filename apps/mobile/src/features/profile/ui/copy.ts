import { formatDate, formatTime } from '../../../shared/format';
import { POT_COPY } from '../../../shared/ui';
import type { SheetError } from './sheet-error';

// Spelled out here: Hermes ships without full pt-BR Intl data, so toLocaleDateString is unreliable.
const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const items = (n: number) => (n === 1 ? '1 item' : `${n} itens`);

// Profile tab copy (#78, UX-02 07-perfil.html). The prototype wins on visible text; ACESSIBILIDADE.md
// wins on what the screen reader says (#143).
export const PROFILE_COPY = {
  overline: 'SUA COZINHA',
  title: 'Perfil',
  loading: 'Abrindo seu perfil',

  // Account card: anonymous in the MVP, with room kept for the future account data.
  namePlaceholder: 'Seu nome aparece aqui',
  anonymous: 'Conta anônima neste aparelho',
  avatar: 'Foto de perfil, em breve',
  name: 'Nome',
  email: 'E-mail',
  soon: 'Em breve',
  unavailable: (field: string) => `${field}, em breve, indisponível`,

  restrictions: 'Restrições',
  emptyRestrictions: 'Alguém tem alergia ou intolerância? Adicione para filtrarmos as sugestões.',
  add: 'Adicionar',
  addRestriction: 'Adicionar restrição',
  removeChip: (name: string) => `Remover ${name}`,
  protectedBadge: 'Protegidas',
  // Visible bubble follows the prototype; the label follows ACESSIBILIDADE.md ("Leitores de tela").
  consentTip: (at: Date) => `Consentimento em ${formatDate(at)} às ${formatTime(at)}`,
  consentLabel: (at: Date) =>
    `Protegidas, consentimento em ${at.getDate()} de ${MONTHS[at.getMonth()]}`,

  removeTitle: (name: string) => `Remover ${name}?`,
  removeBody: (name: string) => `Pratos com ${name.toLowerCase()} podem voltar às sugestões.`,
  removeRevokesConsent: 'Seu consentimento também será retirado.',
  remove: 'Remover',
  removing: 'Removendo…',
  removed: (name: string) => `${name} removido. As sugestões foram atualizadas.`,

  added: (n: number) =>
    `${n === 1 ? 'Restrição adicionada' : `${n} restrições adicionadas`}. As sugestões foram atualizadas.`,
  save: 'Salvar',
  saveLabel: (n: number) => `Salvar, ${items(n)}`,
  saving: 'Salvando…',
  cancel: 'Cancelar',
  close: 'Fechar',
  retry: 'Tentar novamente',

  cuisines: 'Cozinhas preferidas',
  edit: 'Editar',
  editLabel: 'Editar cozinhas preferidas',
  noCuisines: 'Nenhuma escolhida. Sugerimos de todas as culinárias.',
  searchCuisine: 'Buscar culinária',
  noCuisineResults: 'Nenhuma culinária com esse nome.',
  cuisinesSaved: 'Cozinhas salvas. As sugestões foram atualizadas.',

  reminders: 'Lembretes',
  discardTitle: 'Descartar alterações?',
  discard: 'Descartar',
  keepEditing: 'Continuar editando',

  burnt: POT_COPY.burntOverline,
  errors: {
    offline: 'Sem conexão. Nada foi alterado.',
    failed: 'Não deu para salvar. Tente novamente.',
  } satisfies Record<SheetError, string>,

  // No final period: the failure view reads title and detail as "<title>. <detail>".
  loadFailed: 'Não foi possível abrir seu perfil',
  loadFailedDetail: 'Tente de novo em alguns instantes.',
  swapOverline: 'PANELA NOVA',
  swapTitle: 'Abrindo seu perfil…',
  swapBusy: 'Abrindo…',
} as const;
