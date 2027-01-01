import type { TFunction } from 'i18next';
import type { Packing } from './api';

/** O que cada condição põe na mala. Os nomes estão em `surprise.packing.items`. */
const ITEMS: Record<string, string[]> = {
  basics: ['charger', 'toothbrush', 'underwear', 'pajamas', 'medicine'],
  coolNights: ['lightJacket', 'trousers', 'thickSocks'],
  cold: ['heavyCoat', 'scarf', 'gloves', 'beanie', 'thermals'],
  heat: ['lightClothes', 'shorts', 'sunglasses', 'sunscreen', 'hat'],
  beach: ['swimwear', 'flipFlops', 'coverUp', 'sunscreen', 'beachTowel'],
  rain: ['umbrella', 'raincoat', 'waterproofShoes'],
  walking: ['comfyShoes', 'extraSocks', 'daypack', 'waterBottle'],
  hike: ['trailShoes', 'repellent', 'lightTrousers', 'snack'],
  dressy: ['dinnerOutfit', 'dressShoes'],
  passport: ['passport'],
  idCard: ['idCard'],
  adapter: ['adapter'],
  carryOn: ['smallLiquids', 'cabinBag'],
};
export const PACKING_CONDITIONS = Object.keys(ITEMS).filter((key) => key !== 'basics');

export interface PackingGroup {
  key: string;
  title: string;
  items: Array<{ key: string; label: string }>;
}

/** Lista pronta por grupo, sem repetir item que duas condições pedem. */
export function packingGroups(
  t: TFunction,
  packing: Pick<Packing, 'conditions' | 'extras'>,
): PackingGroup[] {
  const used = new Set<string>();
  const groups = ['basics', ...packing.conditions].map((key) => ({
    key,
    title: t(`surprise.packing.conditions.${key}`),
    items: (ITEMS[key] ?? []).flatMap((item) => {
      if (used.has(item)) return [];
      used.add(item);
      return [{ key: item, label: t(`surprise.packing.items.${item}`) }];
    }),
  }));
  const extras = packing.extras.map((label) => ({ key: `extra:${label}`, label }));
  return [
    ...groups,
    { key: 'extras', title: t('surprise.packing.conditions.extras'), items: extras },
  ].filter((group) => group.items.length > 0);
}
