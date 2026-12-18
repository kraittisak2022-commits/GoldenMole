import type { TruckSize } from '../types';

/**
 * One product ordered either as `trips` deliveries of `perTrip` คิว each,
 * or as a direct lump-sum cubic `quantity` (`perTrip: 0, trips: 0, quantity > 0` — ซื้อขายแบบเหมา).
 */
export interface Load {
  perTrip: number;
  trips: number;
  quantity?: number;
}

export const isTripLoad = (l: Load | undefined): boolean => !!l && l.perTrip > 0 && l.trips > 0;

export const isBulkLoad = (l: Load | undefined): l is Load & { quantity: number } =>
  !!l && (l.quantity ?? 0) > 0 && !(l.perTrip > 0 && l.trips > 0);

export function loadQuantity(l: Load | undefined): number {
  if (!l) return 0;
  if (isBulkLoad(l)) return Math.round(l.quantity * 10) / 10;
  if (isTripLoad(l)) return Math.round(l.perTrip * l.trips * 10) / 10;
  return 0;
}

const largestPerTrip = (loads: Load[]) => Math.max(0, ...loads.filter(isTripLoad).map((l) => l.perTrip));

export function suggestTruckSize(totalQuantity: number): TruckSize {
  return totalQuantity > 0 && totalQuantity <= 3 ? 3 : 5;
}

export function truckForLoads(loads: Load[]): TruckSize {
  return suggestTruckSize(largestPerTrip(loads));
}

export function truckFits(size: TruckSize, loads: Load[]): boolean {
  return size >= largestPerTrip(loads);
}

export function totalTrips(loads: Load[]): number {
  return loads.filter(isTripLoad).reduce((sum, l) => sum + Math.floor(l.trips), 0);
}
