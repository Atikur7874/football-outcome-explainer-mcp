import { NodeCache } from "@cacheable/node-cache";

export const apiCache = new NodeCache({
  stdTTL: 60 * 30,
  checkperiod: 60,
  useClones: false,
});

export function readThroughCache<T>(key: string, load: () => Promise<T>, ttlSeconds = 60 * 30): Promise<{ data: T; cached: boolean }> {
  const cachedValue = apiCache.get(key) as T | undefined;
  if (cachedValue !== undefined) {
    return Promise.resolve({ data: cachedValue, cached: true });
  }

  return load().then((data) => {
    apiCache.set(key, data, ttlSeconds);
    return { data, cached: false };
  });
}
