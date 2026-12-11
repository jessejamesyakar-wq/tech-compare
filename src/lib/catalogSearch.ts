/** Shared by the server and the compact, browser-side suggestions. */
interface Searchable {
  name: string;
  brand: string;
  category: string;
  slug?: string;
  id: string;
  releaseYear?: number;
  isPopular?: boolean;
  rating?: number;
}

const categories: Record<string, string> = {
  smartphones: 'telefon telefonlar akilli cep telefonu',
  laptops: 'dizustu bilgisayar laptop notebook',
  tvs: 'televizyon televizyonlar tv',
  smartwatches: 'akilli saat saatler',
  tablets: 'tablet tabletler',
  monitors: 'monitor monitorler',
  headphones: 'kulaklik kulakliklar ses',
  consoles: 'oyun konsolu konsollar',
  appliances: 'ev aletleri beyaz esya',
};

export function normalizeTurkish(text: string): string {
  if (!text) return '';
  return text
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeModel(text: string) {
  return normalizeTurkish(text)
    .replace(/(\d)[\s-]*(gb|tb|hz|mah)\b/g, '$1$2')
    .replace(/(\d)\+/g, '$1 plus')
    .replace(/\bplaystation[\s-]*(\d)/g, 'ps$1')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

export interface SearchEntry<T> {
  item: T;
  name: string;
  brand: string;
  category: string;
  corpus: string;
  units: string[];
}

export function indexProduct<T extends Searchable>(item: T): SearchEntry<T> {
  const name = normalizeModel(item.name);
  const brand = normalizeTurkish(item.brand);
  const category = normalizeTurkish(item.category) + ' ' + (categories[item.category] || '');
  const slug = normalizeModel(item.slug || item.id);
  const corpus = [name, brand, category, slug].join(' ');
  return { item, name, brand, category, corpus, units: corpus.match(/\d+(?:gb|tb|hz|mah)\b/g) || [] };
}

export function rankProducts<T extends Searchable>(index: SearchEntry<T>[], query: string, limit?: number): T[] {
  const q = normalizeModel(query);
  if (!q) return [];
  const terms = q.split(' ');
  const units = terms.filter(term => /^\d+(?:gb|tb|hz|mah)$/.test(term));
  const matches: { item: T; score: number }[] = [];
  for (const entry of index) {
    if (!terms.every(t => entry.corpus.includes(t))) continue;
    // A request for 8 GB must not match the suffix of 128 GB.
    if (!units.every(unit => entry.units.includes(unit))) continue;
    const { item, name, brand, category } = entry;
    let score = name === q ? 1000 : name.startsWith(q) ? 500 : name.includes(q) ? 300 : 0;
    if (name === brand + ' ' + q) score += 700;
    for (const term of terms) {
      if (name.includes(term)) score += 50;
      if (brand.includes(term)) score += 30;
      if (category.includes(term)) score += 15;
    }
    if ((item.releaseYear || 0) >= 2025) score += 25;
    if (item.isPopular) score += 10;
    score += item.rating || 0;
    matches.push({ item, score });
  }
  matches.sort((a,b) => b.score - a.score);
  return matches.slice(0, limit).map(({ item }) => item);
}
