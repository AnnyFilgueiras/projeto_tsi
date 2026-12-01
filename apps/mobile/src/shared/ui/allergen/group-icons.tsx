import type { FC } from 'react';
import type { SvgProps } from 'react-native-svg';
import EggSvg from '../../assets/allergen-groups/egg.svg';
import FishSvg from '../../assets/allergen-groups/fish.svg';
import GlutenSvg from '../../assets/allergen-groups/gluten.svg';
import LegumesSvg from '../../assets/allergen-groups/legumes.svg';
import MilkSvg from '../../assets/allergen-groups/milk.svg';
import NutsSvg from '../../assets/allergen-groups/nuts.svg';
import OthersSvg from '../../assets/allergen-groups/others.svg';
import type { AllergenGroup } from './labels';

/**
 * One colored drawing per display group, not per code (UX-02, #137): the icons live only in the
 * app, so the API and contract stay untouched. A code added to `Outros` inherits its glove.
 */
export const ALLERGEN_GROUP_ICONS: Readonly<Record<AllergenGroup, FC<SvgProps>>> = {
  Glúten: GlutenSvg,
  Leite: MilkSvg,
  Ovos: EggSvg,
  'Peixes e frutos do mar': FishSvg,
  Leguminosas: LegumesSvg,
  'Castanhas e nozes': NutsSvg,
  Outros: OthersSvg,
};

export interface AllergenGroupIconProps {
  readonly group: AllergenGroup;
  readonly size?: number;
}

/** Decorative: the group name is always written next to it, so readers skip it. */
export function AllergenGroupIcon({ group, size = 32 }: AllergenGroupIconProps) {
  const Glyph = ALLERGEN_GROUP_ICONS[group];
  return (
    <Glyph
      width={size}
      height={size}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID={`allergen-group-icon-${group}`}
    />
  );
}
