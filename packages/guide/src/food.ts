/**
 * Food prices, copied by hand on 1 January 2027. Only what could be read in a source that names the Ministry of Railways.
 * Left out because the sources were old or did not agree: tea, coffee, breakfast, janta meal, egg and chicken meals, biryani.
 * To change a price, change `said` and `link` with it. They are for trains where food is not part of the ticket.
 */
const water = { said: '2025-09-20', source: 'Ministry of Railways, reported by All India Radio', link: 'https://www.newsonair.gov.in/railways-reduces-prices-of-packaged-drinking-water-under-gst-benefit' } as const;
export const FOODS = [
  { id: 'WATER_1L', STATION: 14, TRAIN: 14, ...water },
  { id: 'WATER_500', STATION: 9, TRAIN: 9, ...water },
  { id: 'VEG_MEAL', STATION: 70, TRAIN: 80, said: '2025-07-04', source: 'Ministry of Railways on X, reported by The Uttam Hindu', link: 'https://www.theuttamhindu.com/india/irctc-food-prices-railway-ministry-479962' },
] as const;
export type Food = (typeof FOODS)[number];
export type FoodId = Food['id'];
export type Place = 'TRAIN' | 'STATION';

/** What this many cost at the known price, and how much more was asked. Null if the numbers make no sense. */
export function checkPrice(id: FoodId, place: Place, count: number, paid: number): { readonly known: number; readonly over: number } | null {
  if (!Number.isInteger(count) || count < 1 || count > 20 || !(paid >= 0 && paid <= 100_000)) return null;
  const known = FOODS.find((f) => f.id === id)![place] * count; return { known, over: Math.max(0, Math.round((paid - known) * 100) / 100) };
}
/** Announced more than a year before `today`. It may have changed since. */
export const isOld = (food: Pick<Food, 'said'>, today: string): boolean => `${Number(food.said.slice(0, 4)) + 1}${food.said.slice(4)}` < today;
