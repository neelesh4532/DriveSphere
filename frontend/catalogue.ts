/** Shared marketplace presentation logic. Money is always integer paise. */
export interface Quote {
  daily_paise: number;
  total_paise: number;
  deposit_paise: number;
  days: number;
  pricing_reason: string;
}
export interface Vehicle {
  id: number;
  name: string;
  city: string;
  category: string;
  powertrain: string;
  seats: number;
  quote: Quote;
  score?: number;
  reasons?: string[];
  estimated_tailpipe_kg?: number;
}
export type SortMode = 'default' | 'price' | 'seats';
const formatter = new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR', maximumFractionDigits: 2});
export const money = (paise: number): string => formatter.format(paise / 100);
export function sortVehicles(vehicles: readonly Vehicle[], mode: string): Vehicle[] {
  const result = [...vehicles];
  if (mode === 'price') result.sort((a,b) => a.quote.daily_paise - b.quote.daily_paise);
  if (mode === 'seats') result.sort((a,b) => b.seats - a.seats);
  return result;
}
export function toggleSelection(selected: ReadonlySet<number>, id: number): Set<number> | null {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else if (next.size < 3) next.add(id);
  else return null;
  return next;
}
export function comparisonRows(): ReadonlyArray<readonly [string, (vehicle: Vehicle) => string | number]> {
  return [
    ['City', v => v.city], ['Powertrain', v => v.powertrain], ['Seats', v => v.seats],
    ['Daily rate', v => money(v.quote.daily_paise)], ['Rental total', v => money(v.quote.total_paise)],
    ['Refundable deposit', v => money(v.quote.deposit_paise)],
    ['Due at simulated checkout', v => money(v.quote.total_paise + v.quote.deposit_paise)]
  ];
}
