export const PORTFOLIO_CACHE_TTL_MS = 30_000;
export const PORTFOLIO_CACHE_LIMIT = 200;
const SIGNED_URL_CACHE_TTL_MS = 45 * 60 * 1000;
const SIGNED_URL_CACHE_LIMIT = 2_000;

export const portfolioCache = new Map<string, { expires: number; data: unknown }>();
export const pendingPortfolio = new Map<string, Promise<unknown>>();
export const mapCache = new Map<string, { expires: number; data: unknown }>();
export const pendingMap = new Map<string, Promise<unknown>>();
const signedUrlCache = new Map<string, { expires: number; url: string }>();

let cacheEpoch = 0;
let signedUrlGeneration = 0;

export function getCacheEpoch(): number {
  return cacheEpoch;
}

export function isCacheDisabled(): boolean {
  return Boolean(process.env.VITEST);
}

export function boundedSet<K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void {
  if (cache.size >= limit && !cache.has(key)) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

/** Invalidate cached landlord portfolio and map data for a user (or all users). */
export function invalidateLandlordPortfolioCache(userId?: string): void {
  cacheEpoch += 1;
  if (userId) {
    portfolioCache.delete(userId);
    mapCache.delete(userId);
  } else {
    portfolioCache.clear();
    mapCache.clear();
  }
}


export function resetSignedPhotoCache(): void {
  signedUrlGeneration += 1;
  signedUrlCache.clear();
}

/** Sign property-draft-media paths with a 45-minute bounded memory cache. */
export async function signPropertyDraftMediaUrls(
  paths: string[],
): Promise<{ signed: Map<string, string>; mediaError: boolean }> {
  const signed = new Map<string, string>();
  if (!paths.length) return { signed, mediaError: false };

  const now = Date.now();
  const bypassCache = isCacheDisabled();
  const generation = signedUrlGeneration;
  const missing: string[] = [];

  for (const path of paths) {
    const cached = bypassCache ? undefined : signedUrlCache.get(path);
    if (cached && cached.expires > now) {
      signed.set(path, cached.url);
      continue;
    }
    if (cached) signedUrlCache.delete(path);
    missing.push(path);
  }

  let mediaError = false;
  if (missing.length) {
    try {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { data, error } = await createAdminClient().storage.from("property-draft-media").createSignedUrls(missing, 3600);
      if (error || !Array.isArray(data)) {
        mediaError = true;
      } else {
        const expires = now + SIGNED_URL_CACHE_TTL_MS;
        for (const item of data) {
          if (item.path && item.signedUrl && !item.error) {
            signed.set(item.path, item.signedUrl);
            if (!bypassCache && generation === signedUrlGeneration) {
              boundedSet(signedUrlCache, item.path, { expires, url: item.signedUrl }, SIGNED_URL_CACHE_LIMIT);
            }
          }
        }
      }
    } catch {
      mediaError = true;
    }
  }

  return { signed, mediaError };
}
