/**
 * Client-side product search, backed by an asynchronously loaded catalogue index.
 * 
 * Features:
 * - Pure client-side in-memory index loaded once and cached in memory.
 * - Reuses a single pending index request and caches validated entries.
 * - Full Turkish character tolerance (İ, ı, I, i, ç, ğ, ö, ş, ü).
 * - Multi-token matching across name, brand, model, and category.
 */

import { indexProduct, rankProducts, type SearchEntry } from './catalogSearch';
export { normalizeTurkish } from './catalogSearch';

export interface CompactSearchProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  image: string;
  rating?: number;
  isPopular?: boolean;
  releaseYear?: number;
}

type IndexedProduct = SearchEntry<CompactSearchProduct>;

let cachedIndex: IndexedProduct[] | null = null;
let fetchPromise: Promise<IndexedProduct[]> | null = null;

// Initialize and pre-index the catalog in client memory
export async function initClientSearch(): Promise<IndexedProduct[]> {
  if (cachedIndex && cachedIndex.length > 0) {
    return cachedIndex;
  }

  if (fetchPromise) {
    return fetchPromise;
  }

  fetchPromise = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch('/data/search-index.json', {
        headers: { 'Accept': 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        console.warn('Failed to load search index from /data/search-index.json');
        return [];
      }
      const data: unknown = await res.json();
      if (!Array.isArray(data)) return [];

      const valid = data.filter((p): p is CompactSearchProduct => p && typeof p === 'object' &&
        typeof p.id === 'string' && p.id.length > 0 && typeof p.name === 'string' && p.name.length > 0 &&
        typeof p.slug === 'string' && typeof p.category === 'string' && typeof p.brand === 'string');
      cachedIndex = valid.map(indexProduct);
      return cachedIndex;
    } catch (err) {
      console.error('Error initializing client search index:', err);
      return [];
    } finally {
      clearTimeout(timeout);
      fetchPromise = null;
    }
  })();

  return fetchPromise;
}

// Wait before searching so a user's first query is rerun when the index arrives.
export async function searchLocalProductsAsync(query: string, limit = 8): Promise<CompactSearchProduct[]> {
  if (!query.trim()) return [];
  const index = await initClientSearch();
  if (!index.length) throw new Error('Arama önerileri yüklenemedi.');
  return searchLocalProducts(query, limit);
}

// Synchronous instant in-memory search
export function searchLocalProducts(
  query: string,
  limit: number = 8
): CompactSearchProduct[] {
  if (!query.trim()) return [];

  // If index is not yet loaded, trigger fetch in background
  if (!cachedIndex || cachedIndex.length === 0) {
    initClientSearch();
    return [];
  }

  return rankProducts(cachedIndex, query, limit);
}
