import type { AllergenCode } from '@panelada/allergen-rules/rules';

export type AllergenGroup =
  | 'Glúten'
  | 'Leite'
  | 'Ovos'
  | 'Peixes e frutos do mar'
  | 'Leguminosas'
  | 'Castanhas e nozes'
  | 'Outros';

/** Display order of the groups in allergen selection (§1.4). */
export const ALLERGEN_GROUPS: readonly AllergenGroup[] = [
  'Glúten',
  'Leite',
  'Ovos',
  'Peixes e frutos do mar',
  'Leguminosas',
  'Castanhas e nozes',
  'Outros',
];

export interface AllergenLabel {
  /** One-line label for recipes, tags and the Profile list. */
  readonly label: string;
  /** Selection chips: the name stands out and `kind` sits below it (UX-02, #137). */
  readonly name: string;
  /** Tells an allergy from an intolerance, so Leite and Lactose stop looking like duplicates. */
  readonly kind?: string;
  readonly group: AllergenGroup;
}

/** Friendly pt-BR label and selection group of each controlled allergen code (§1.4). */
export const ALLERGEN_LABELS: Readonly<Record<AllergenCode, AllergenLabel>> = {
  trigo_centeio_cevada_aveia: {
    label: 'Trigo, centeio, cevada e aveia (glúten)',
    name: 'Trigo, centeio, cevada e aveia',
    kind: 'glúten',
    group: 'Glúten',
  },
  leite: {
    label: 'Leite (proteína do leite)',
    name: 'Leite',
    kind: 'alergia à proteína',
    group: 'Leite',
  },
  lactose: {
    label: 'Lactose (intolerância)',
    name: 'Lactose',
    kind: 'intolerância',
    group: 'Leite',
  },
  ovo: { label: 'Ovos', name: 'Ovos', group: 'Ovos' },
  peixe: { label: 'Peixes', name: 'Peixes', group: 'Peixes e frutos do mar' },
  crustaceos: { label: 'Crustáceos', name: 'Crustáceos', group: 'Peixes e frutos do mar' },
  amendoim: { label: 'Amendoim', name: 'Amendoim', group: 'Leguminosas' },
  soja: { label: 'Soja', name: 'Soja', group: 'Leguminosas' },
  amendoa: { label: 'Amêndoa', name: 'Amêndoa', group: 'Castanhas e nozes' },
  avela: { label: 'Avelã', name: 'Avelã', group: 'Castanhas e nozes' },
  castanha_caju: {
    label: 'Castanha-de-caju',
    name: 'Castanha-de-caju',
    group: 'Castanhas e nozes',
  },
  castanha_brasil: {
    label: 'Castanha-do-pará',
    name: 'Castanha-do-pará',
    group: 'Castanhas e nozes',
  },
  macadamia: { label: 'Macadâmia', name: 'Macadâmia', group: 'Castanhas e nozes' },
  noz: { label: 'Nozes', name: 'Nozes', group: 'Castanhas e nozes' },
  peca: { label: 'Pecã', name: 'Pecã', group: 'Castanhas e nozes' },
  pistache: { label: 'Pistache', name: 'Pistache', group: 'Castanhas e nozes' },
  pinoli: { label: 'Pinoli', name: 'Pinoli', group: 'Castanhas e nozes' },
  castanha_castanea: {
    label: 'Castanha-portuguesa',
    name: 'Castanha-portuguesa',
    group: 'Castanhas e nozes',
  },
  latex: { label: 'Látex natural', name: 'Látex natural', group: 'Outros' },
};

export function allergenLabel(code: AllergenCode): string {
  return ALLERGEN_LABELS[code].label;
}
