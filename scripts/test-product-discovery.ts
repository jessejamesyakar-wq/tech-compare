/** Run after preDeployCheck with npx tsx scripts/test-product-discovery.ts. */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { GET } from '../src/app/api/search/route';
import { getStoredProducts } from '../src/lib/adminData';
import * as data from '../src/lib/data';
import { initClientSearch, searchLocalProducts, type CompactSearchProduct } from '../src/lib/clientSearch';
import { evaluateProductPricing } from '../src/lib/pricing/unifiedPriceEvaluator';
import { getSearchPrice } from '../src/lib/searchPresentation';

const detail = {
  smartphones: data.getSmartphoneById, tvs: data.getTVById, laptops: data.getLaptopById,
  tablets: data.getTabletById, smartwatches: data.getSmartwatchById,
  headphones: data.getHeadphoneById, consoles: data.getConsoleById,
  appliances: data.getApplianceById, monitors: data.getMonitorById,
};
const categories = {
  smartphones: 'telefon', laptops: 'dizüstü bilgisayar', tvs: 'televizyon', tablets: 'tablet',
  smartwatches: 'akıllı saat', appliances: 'beyaz eşya', monitors: 'monitör',
  consoles: 'oyun konsolu', headphones: 'kulaklık',
};

async function main() {
  const catalog = getStoredProducts();
  const index: CompactSearchProduct[] = JSON.parse(readFileSync('public/data/search-index.json', 'utf8'));
  const byId = new Map(index.map(p => [p.id, p]));
  assert.equal(byId.size, index.length, 'duplicate suggestion');
  let active = 0, fresh = 0, emptySpecs = 0, undated = 0;
  for (const product of catalog) {
    const { id, slug, category } = product;
    const hidden = data.isCanonicalExcluded(id) || data.isCanonicalExcluded(slug);
    const expected = hidden ? undefined : id;
    const lookup = detail[category as keyof typeof detail];
    assert.ok(lookup, category);
    assert.equal(data.getPublicProductById(id)?.id, expected, 'API ID ' + id);
    assert.equal(data.getPublicProductBySlug(slug || id)?.id, expected, 'URL slug ' + slug);
    assert.equal((await lookup(slug || id))?.id, expected, 'detail ' + slug);
    const suggestion = byId.get(id);
    if (hidden) { assert.equal(suggestion, undefined); continue; }
    active++;
    assert.ok(suggestion, id);
    assert.equal(suggestion.slug, slug || id);
    assert.equal(suggestion.name, product.name);
    assert.equal(suggestion.category, category);
    assert.equal(suggestion.releaseYear, data.getPublicProductById(id)?.releaseYear || undefined, id);
    assert.ok(!('basePrice' in suggestion), 'raw reference price in suggestions');
    if (suggestion.image?.startsWith('/')) assert.ok(existsSync('public' + suggestion.image), id);
    const pricing = evaluateProductPricing(product);
    assert.equal(evaluateProductPricing(data.toCatalogProduct(product)).displayPrice, pricing.displayPrice, id);
    if (pricing.isFresh) fresh++;
    if (!Object.keys(product.specs || {}).length) emptySpecs++;
    if (!product.releaseYear) undated++;
  }
  assert.equal(index.length, active);
  assert.equal(data.getPublicProductBySlug('apple-iphone-17-256-gb')?.releaseYear, 2025);
  assert.equal(data.getPublicProductBySlug('apple-iphone-17e-512-gb')?.releaseYear, 2026);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => Response.json(index);
    assert.equal((await initClientSearch()).length, active);
  } finally { globalThis.fetch = originalFetch; }
  for (const [category, q] of Object.entries(categories)) {
    const matches = await data.searchProducts(q);
    assert.ok(matches.some(p => p.category === category), q);
  }
  const queries = [...Object.values(categories), 'iPhone 17 256GB', 'iPhone 17 256 GB', 'Galaxy S24+', 'PS5'];
  for (const q of queries) {
    const response = await GET(new NextRequest('https://example.org/api/search?limit=8&q=' + encodeURIComponent(q)));
    assert.equal(response.status, 200);
    const rows = await response.json();
    assert.ok(rows.length, q);
    assert.deepEqual(rows.map((p: {id: string}) => p.id), searchLocalProducts(q).map(p => p.id), q);
    if (q.startsWith('iPhone')) assert.equal(rows[0].id, 'apple-apple-iphone-17-256-gb-1027084');
    for (const row of rows) {
      if (row.displayMode === 'no_offer') {
        assert.equal(row.basePrice, null);
        assert.equal(getSearchPrice({ ...row, basePrice: 999 }).value, null);
      }
    }
  }
  const now = Date.now();
  const offer = { storeName: 'Test', price: 123, inStock: true, url: 'https://example.org/p/123',
    isSearchLink: false, lastCheckedAt: new Date(now - 1000).toISOString(), sourceType: 'retailer' as const };
  const evaluate = (extra: object) => evaluateProductPricing({ ...catalog[0], storeOffers: [{ ...offer, ...extra }] }, now);
  assert.equal(evaluate({}).isFresh, true);
  for (const extra of [{ stockStatus: 'out_of_stock' }, { sourceType: 'unverified' }, { storeName: '' },
    { isSearchLink: true }, { lastCheckedAt: new Date(now + 3600000).toISOString() }]) {
    assert.equal(evaluate(extra).isFresh, false, JSON.stringify(extra));
  }
  console.log({ active, hidden: catalog.length - active, fresh, emptySpecs, undated, queries: queries.length });
}

main().catch(error => { console.error(error); process.exitCode = 1; });
