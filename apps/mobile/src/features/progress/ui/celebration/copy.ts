import { formatStars } from '../../../../shared/format';
import type { CelebrationView } from '../../domain/celebration';

// Celebration copy (§9, UX-02E #141), trimmed for a clean screen. Numbers the progress bar
// already shows live only in accessibility labels.
export const CELEBRATION_COPY = {
  firstTitle: 'Prato concluído!',
  repeatTitle: 'Mais um registro!',
  genericTitle: 'Avaliação salva!',
  starsA11y: (stars: number) => `Sua nota: ${formatStars(stars)} de 5 estrelas`,
  cuisineMissing: (missing: number, name: string) =>
    missing === 1
      ? `Falta 1 prato da culinária ${name}`
      : `Faltam ${missing} pratos da culinária ${name}`,
  cuisineComplete: (name: string) => `Culinária ${name} completa!`,
  cuisineA11y: (name: string, completed: number, total: number) =>
    `Culinária ${name}: ${completed} de ${total} pratos`,
  evolutionLabel: 'EVOLUÇÃO DESBLOQUEADA',
  evolutionLevel: (level: number) => `NÍVEL ${level}`,
  mysteryDish: 'Prato misterioso',
  meet: 'Conhecer',
  badgeOverline: (count: number) => (count > 1 ? 'BADGES CONQUISTADOS' : 'BADGE CONQUISTADO'),
  badgeA11y: (name: string) => `${name}, conquistado`,
  // RN04: a badge is never taken back.
  badgeForever: 'É seu para sempre.',
  repeatCount: (count: number) => `Você já registrou ${count} preparos deste prato.`,
  seeCollection: 'Ver na Coleção',
  backToKitchen: 'Voltar para Cozinha',
} as const;

/**
 * One-sentence summary spoken when the Celebration opens (ACESSIBILIDADE.md, UX-02E):
 * "Prato concluído. Nota 4,5. Falta 1 prato da culinária Italiana. Evolução desbloqueada:
 * Tagliatelle. Badge Além do Básico."
 */
export function buildCelebrationSummary(view: CelebrationView): string {
  const parts: string[] = [
    view.dishName ? (view.isRepeat ? 'Mais um registro.' : 'Prato concluído.') : 'Avaliação salva.',
  ];
  if (view.stars !== null) {
    parts.push(`Nota ${formatStars(view.stars)}.`);
  }
  if (view.isRepeat && view.repeatCount > 1) {
    parts.push(CELEBRATION_COPY.repeatCount(view.repeatCount));
  }
  if (view.cuisine) {
    const { name, after } = view.cuisine;
    parts.push(
      after.missing === 0
        ? `Culinária ${name} completa.`
        : `${CELEBRATION_COPY.cuisineMissing(after.missing, name)}.`,
    );
  }
  for (const evolution of view.evolutions) {
    parts.push(`Evolução desbloqueada: ${evolution.name}.`);
  }
  for (const badge of view.badges) {
    parts.push(`Badge ${badge.name}.`);
  }
  return parts.join(' ');
}
