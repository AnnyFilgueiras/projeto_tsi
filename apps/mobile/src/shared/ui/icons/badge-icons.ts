import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';
import BadgeArrivalArabiaSvg from '../../assets/icons/badge-arrival-arabia.svg';
import BadgeBeyondBasicsSvg from '../../assets/icons/badge-beyond-basics.svg';
import BadgeEvolutionMasterSvg from '../../assets/icons/badge-evolution-master.svg';
import BadgeFirstFireSvg from '../../assets/icons/badge-first-fire.svg';
import BadgeGreatCivilizationsSvg from '../../assets/icons/badge-great-civilizations.svg';
import BadgeKitchenAlchemistSvg from '../../assets/icons/badge-kitchen-alchemist.svg';
import BadgeMiniChefSvg from '../../assets/icons/badge-mini-chef.svg';
import BadgePersonalTouchSvg from '../../assets/icons/badge-personal-touch.svg';
import BadgeRoutineChefSvg from '../../assets/icons/badge-routine-chef.svg';
import BadgeStampedPassportSvg from '../../assets/icons/badge-stamped-passport.svg';
import BadgeWorldKingSvg from '../../assets/icons/badge-world-king.svg';
import BadgeSvg from '../../assets/icons/badge.svg';

/**
 * Badge icon registry (GAM-03 / ADR-016): kept separate from UI `ICONS` so badge artwork
 * (multicolor medal art, GAM-04A–GAM-04K) never pollutes `IconName`. Keys match the seed's
 * `iconKey`; adding a badge = drop `badge-<key>.svg` in shared/assets/icons and register it here.
 */
export const BADGE_ICONS: Readonly<Record<string, FC<SvgProps>>> = {
  'arrival-arabia': BadgeArrivalArabiaSvg,
  'beyond-basics': BadgeBeyondBasicsSvg,
  'evolution-master': BadgeEvolutionMasterSvg,
  'first-fire': BadgeFirstFireSvg,
  'great-civilizations': BadgeGreatCivilizationsSvg,
  'kitchen-alchemist': BadgeKitchenAlchemistSvg,
  'mini-chef': BadgeMiniChefSvg,
  'personal-touch': BadgePersonalTouchSvg,
  'routine-chef': BadgeRoutineChefSvg,
  'stamped-passport': BadgeStampedPassportSvg,
  'world-king': BadgeWorldKingSvg,
};

export interface ResolvedBadgeIcon {
  readonly key: string;
  readonly Glyph: FC<SvgProps>;
}

/**
 * Resolves a badge `iconKey` to its registered SVG or silently falls back to the generic `badge`
 * icon (RN04: an unknown or missing key never hides a badge or logs an error).
 */
export function resolveBadgeIcon(
  iconKey?: string,
  registry: Readonly<Record<string, FC<SvgProps>>> = BADGE_ICONS,
): ResolvedBadgeIcon {
  if (typeof iconKey === 'string' && Object.hasOwn(registry, iconKey)) {
    const Glyph = registry[iconKey];
    if (Glyph) {
      return { key: iconKey, Glyph };
    }
  }
  return { key: 'badge', Glyph: BadgeSvg };
}
