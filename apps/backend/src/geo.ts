import type { CommunityLocation } from './types.js';

export interface NearbyQuery { latitude?: number; longitude?: number; radiusKm?: number; sort?: 'latest' | 'distance' }

export function validCoordinates(latitude: unknown, longitude: unknown): boolean {
  return typeof latitude === 'number' && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
    typeof longitude === 'number' && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180;
}

export function validateNearbyQuery(input: NearbyQuery, required = false) {
  const hasCoordinates = input.latitude !== undefined || input.longitude !== undefined;
  if ((hasCoordinates || required) && !validCoordinates(input.latitude, input.longitude)) throw new Error('请提供完整有效的坐标');
  if (input.sort !== undefined && input.sort !== 'latest' && input.sort !== 'distance') throw new Error('排序方式无效');
  if (!hasCoordinates && (input.radiusKm !== undefined || input.sort === 'distance')) throw new Error('附近半径和距离排序需要坐标');
  if (input.radiusKm !== undefined && (typeof input.radiusKm !== 'number' || !Number.isFinite(input.radiusKm) || input.radiusKm < 0.1 || input.radiusKm > 50)) throw new Error('半径须在 0.1 到 50 公里之间');
  return hasCoordinates ? { latitude: input.latitude!, longitude: input.longitude!, radiusMeters: (input.radiusKm ?? 5) * 1000 } : undefined;
}

export function normalizeCommunityLocation(input: unknown): CommunityLocation | undefined {
  if (input === undefined) return undefined;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('地点无效');
  const value = input as Record<string, unknown>;
  if (!validCoordinates(value.latitude, value.longitude)) throw new Error('地点坐标无效');
  if (typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 100) throw new Error('地点名称需要 1-100 个字符');
  if (value.address !== undefined && (typeof value.address !== 'string' || value.address.trim().length > 500)) throw new Error('地点地址最多 500 个字符');
  return { latitude: value.latitude as number, longitude: value.longitude as number, name: value.name.trim(), ...(typeof value.address === 'string' && value.address.trim() ? { address: value.address.trim() } : {}) };
}

/** Straight-line estimate between GCJ-02 points, in meters. */
export function distanceMeters(latitude: number, longitude: number, targetLatitude: number, targetLongitude: number) {
  const radians = Math.PI / 180;
  const a = Math.sin((targetLatitude - latitude) * radians / 2) ** 2 + Math.cos(latitude * radians) * Math.cos(targetLatitude * radians) * Math.sin((targetLongitude - longitude) * radians / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, a))));
}
