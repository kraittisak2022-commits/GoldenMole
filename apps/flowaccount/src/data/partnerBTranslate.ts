import { useEffect, useMemo, useState } from 'react';
import { needsRemoteTranslation } from '../lib/partnerBTranslate';

const STORAGE_KEY = 'fa_partner_b_zh_cache_v1';

let memoryCache: Record<string, string> | null = null;
const inflightTexts = new Set<string>();

function loadCache(): Record<string, string> {
  if (memoryCache) return memoryCache;
  if (typeof window === 'undefined') {
    memoryCache = {};
    return memoryCache;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      memoryCache = {};
      return memoryCache;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) {
          clean[k] = v.trim();
        }
      }
      memoryCache = clean;
      return memoryCache;
    }
  } catch {
    // Ignore storage read errors
  }
  memoryCache = {};
  return memoryCache;
}

function persistCache(next: Record<string, string>): void {
  memoryCache = next;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota / storage errors
  }
}

function getTranslateEndpoint(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/api/translate-zh`;
  }
  return '/api/translate-zh';
}

/**
 * Automatically translates any Thai strings not covered by Tier 1 synchronous
 * rules into Simplified Chinese via `/api/translate-zh` and caches them in localStorage.
 */
export function useAutoChineseTranslations(texts: string[]): Record<string, string> {
  const [cache, setCache] = useState<Record<string, string>>(() => ({ ...loadCache() }));

  const pendingSignature = useMemo(() => {
    const currentCache = loadCache();
    const uniquePending = Array.from(
      new Set(
        texts
          .map((t) => (t || '').trim().replace(/\s+/g, ' '))
          .filter((t) => t.length > 0 && !currentCache[t] && needsRemoteTranslation(t)),
      ),
    ).sort();
    return uniquePending.join('\n');
  }, [texts, cache]);

  useEffect(() => {
    if (!pendingSignature) return;
    const toFetch = pendingSignature
      .split('\n')
      .filter((t) => Boolean(t) && !inflightTexts.has(t));
    if (toFetch.length === 0) return;
    if (typeof fetch !== 'function') return;

    for (const t of toFetch) inflightTexts.add(t);
    let cancelled = false;

    (async () => {
      try {
        const res = await fetch(getTranslateEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts: toFetch }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { translations?: Record<string, string> };
        const incoming = json?.translations;
        if (!incoming || typeof incoming !== 'object') return;

        const merged = { ...loadCache() };
        let changed = false;
        for (const [k, v] of Object.entries(incoming)) {
          if (typeof v === 'string' && v.trim() && merged[k] !== v.trim()) {
            merged[k] = v.trim();
            changed = true;
          }
        }
        if (changed) {
          persistCache(merged);
          if (!cancelled) {
            setCache({ ...merged });
          }
        }
      } catch {
        // Silent fallback when offline or in unmocked unit test environment
      } finally {
        for (const t of toFetch) inflightTexts.delete(t);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingSignature]);

  return cache;
}
