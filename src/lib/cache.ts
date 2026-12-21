interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Scoped TTL read-through cache for derived summaries (balances, analytics, dashboards).
 * Firestore remains the sole authoritative source of truth; financial mutations
 * explicitly invalidate relevant group and user prefixes immediately.
 */
class ScopedFinanceCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private defaultTtlMs = 60_000;

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number = this.defaultTtlMs): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  invalidateGroup(groupId: string): void {
    this.invalidatePrefix(`group:${groupId}`);
    this.invalidatePrefix('dashboard:');
    this.invalidatePrefix('analytics:');
  }

  clearAll(): void {
    this.store.clear();
  }

  stats(): { entryCount: number } {
    const now = Date.now();
    for (const [k, v] of this.store.entries()) {
      if (now > v.expiresAt) this.store.delete(k);
    }
    return { entryCount: this.store.size };
  }
}

export const financeCache = new ScopedFinanceCache();
