import { isIP } from 'node:net';

export type RateLimitEntry = { count: number; start: number };
export const RECRUITMENT_RATE_LIMIT = { windowMs: 60_000, requests: 20, maxKeys: 10_000 };

/** Bounded local defense only. The edge must normalize forwarded IPs and limit across replicas. */
export function recruitmentIp(forwarded: string | null, real: string | null): string {
  const candidate = (forwarded?.split(',', 1)[0] || real || '').trim();
  return candidate.length <= 45 && isIP(candidate) ? candidate : 'unknown';
}

export function createRecruitmentLimiter(store: Map<string, RateLimitEntry>, now = Date.now) {
  let lastSweep = -Infinity;
  return (ip: string): boolean => {
    const time = now();
    // At most one bounded scan per second, including under high-cardinality abuse.
    if (time - lastSweep >= 1000 || time < lastSweep) {
      for (const [key, entry] of store) {
        if (time - entry.start >= RECRUITMENT_RATE_LIMIT.windowMs || time < entry.start) store.delete(key);
      }
      lastSweep = time;
    }
    const key = ip.length <= 45 ? ip : 'unknown';
    let entry = store.get(key);
    if (entry && time - entry.start >= RECRUITMENT_RATE_LIMIT.windowMs) {
      store.delete(key); entry = undefined;
    }
    if (!entry) {
      // Do not evict active counters: attackers must not reset their quota by flooding new keys.
      if (store.size >= RECRUITMENT_RATE_LIMIT.maxKeys) return true;
      store.set(key, { count: 1, start: time }); return false;
    }
    if (entry.count >= RECRUITMENT_RATE_LIMIT.requests) return true;
    entry.count++; return false;
  };
}
