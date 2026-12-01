import type { FC } from 'react';
import { StyleSheet, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';
import AustraliaSvg from '../assets/flags/australia.svg';
import BrazilSvg from '../assets/flags/brazil.svg';
import FranceSvg from '../assets/flags/france.svg';
import GenericFlagSvg from '../assets/flags/generic.svg';
import GreeceSvg from '../assets/flags/greece.svg';
import ItalySvg from '../assets/flags/italy.svg';
import JapanSvg from '../assets/flags/japan.svg';
import MexicoSvg from '../assets/flags/mexico.svg';
import MoroccoSvg from '../assets/flags/morocco.svg';
import ThailandSvg from '../assets/flags/thailand.svg';
import { borderWidth, colors, radius } from '../theme';

export interface CuisineOrigin {
  readonly flag: FC<SvgProps>;
  /** Country in pt-BR; `undefined` for cuisines that span many countries (Árabe). */
  readonly country?: string;
}

/**
 * Flag and country of each catalog cuisine, keyed by its fixed seed id (UX-02, #137). The
 * contract has no country field, so this stays app-side, like the allergen group icons; an id
 * outside the map gets the generic flag and only its region.
 */
export const CUISINE_ORIGINS: Readonly<Record<string, CuisineOrigin>> = {
  '10000000-0000-4000-8000-000000000001': { flag: ItalySvg, country: 'Itália' },
  '10000000-0000-4000-8000-000000000002': { flag: FranceSvg, country: 'França' },
  '10000000-0000-4000-8000-000000000003': { flag: GreeceSvg, country: 'Grécia' },
  '10000000-0000-4000-8000-000000000005': { flag: JapanSvg, country: 'Japão' },
  '10000000-0000-4000-8000-000000000006': { flag: ThailandSvg, country: 'Tailândia' },
  '10000000-0000-4000-8000-000000000007': { flag: BrazilSvg, country: 'Brasil' },
  '10000000-0000-4000-8000-000000000008': { flag: MexicoSvg, country: 'México' },
  '10000000-0000-4000-8000-000000000009': { flag: MoroccoSvg, country: 'Marrocos' },
  '10000000-0000-4000-8000-000000000010': { flag: AustraliaSvg, country: 'Austrália' },
};

const GENERIC: CuisineOrigin = { flag: GenericFlagSvg };

export function cuisineOrigin(cuisineId: string): CuisineOrigin {
  return CUISINE_ORIGINS[cuisineId] ?? GENERIC;
}

/** Continent codes of the download set (`america` is not split into North and South). */
const CONTINENT_LABELS: Readonly<Record<string, string>> = {
  africa: 'África',
  america: 'América',
  asia: 'Ásia',
  europe: 'Europa',
  oceania: 'Oceania',
};

/** "Ásia e África"; unknown codes are dropped instead of shown raw. */
export function regionLabel(continents: readonly string[]): string {
  const names = continents.flatMap((code) => CONTINENT_LABELS[code] ?? []);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

export interface CuisineFlagProps {
  readonly cuisineId: string;
}

export const FLAG_WIDTH = 40;
export const FLAG_HEIGHT = 28;

/** Decorative 40×28 flag: the cuisine name already says the country, so readers skip it. */
export function CuisineFlag({ cuisineId }: CuisineFlagProps) {
  const Flag = cuisineOrigin(cuisineId).flag;
  return (
    <View
      style={styles.flag}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Flag width={FLAG_WIDTH} height={FLAG_HEIGHT} preserveAspectRatio="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  // A hairline keeps white flags (Japão) from melting into the creme row.
  flag: {
    width: FLAG_WIDTH,
    height: FLAG_HEIGHT,
    borderRadius: radius.sm,
    borderWidth: borderWidth.divider,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});
