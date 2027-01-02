export type Bounds = [west: number, south: number, east: number, north: number];

export function boundsOf(items: ReadonlyArray<{ lat: number; lng: number }>): Bounds | null {
  if (items.length === 0) return null;
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { lat, lng } of items) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west, south, east, north];
}
