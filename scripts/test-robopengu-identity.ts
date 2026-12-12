import assert from 'node:assert/strict';
import { getStoredProducts } from '../src/lib/adminData';
import {
  tryExtractComparisonFromMessage, resolveCompareProducts, findProductByNameOrId,
  conflictsWithNamedIdentity, nearestCatalogNames,
} from '../src/lib/ai/resolvers';

const catalog = getStoredProducts();
const before = JSON.stringify(catalog);
const has = (pattern: RegExp) => catalog.some(p => pattern.test(p.name));
const compare = (prompt: string) => resolveCompareProducts(tryExtractComparisonFromMessage(prompt)!);

// A neighbouring generation is never substituted for the one that was asked.
for (const [asked, absent, neighbour] of [
  ['Apple Watch Ultra 3', /Apple Watch Ultra 3/, /Apple Watch Ultra 2/],
  ['Galaxy Watch 8', /Galaxy Watch 8/, /Galaxy Watch 7/],
  ['Sony WH-1000XM6', /WH-1000XM6/, /WH-1000XM5/],
] as const) {
  if (has(absent)) continue; // The record now exists; resolving it is correct.
  assert.equal(findProductByNameOrId(catalog, asked), null, asked);
  assert.ok(nearestCatalogNames(asked, catalog).some(name => neighbour.test(name)), `${asked}: nearest names`);
}
const watches = compare('Apple Watch Ultra 3 ile Galaxy Watch 8 karşılaştır');
if (!has(/Apple Watch Ultra 3/) && !has(/Galaxy Watch 8/)) {
  assert.equal(watches.ok, false);
  assert.match(watches.message!, /başka bir modeli onun yerine koymuyorum/);
  assert.match(watches.message!, /Apple Watch Ultra 2/);
}

// The asked tier is kept: M5 Pro is not M5 Max, MacBook Air is not iPad Air.
const laptops = compare('MacBook Pro M5 Pro ile MacBook Air M4 karşılaştır');
assert.ok(laptops.ok, laptops.message);
assert.match(laptops.data!.products[0].name, /MacBook Pro .*M5 Pro/);
assert.doesNotMatch(laptops.data!.products[0].name, /Max/);
assert.match(laptops.data!.products[1].name, /MacBook Air .*M4/);

// A console name does not resolve to a headset that mentions the console.
const xbox = findProductByNameOrId(catalog, 'Xbox Series X');
assert.ok(xbox === null || xbox.category === 'consoles');
const consoles = compare('PlayStation 5 ile Xbox Series X karşılaştır');
assert.ok(consoles.ok || !/farklı kategorilerden/.test(consoles.message!), consoles.message);
const ps5 = findProductByNameOrId(catalog, 'PlayStation 5');
assert.equal(ps5?.category, 'consoles');
assert.doesNotMatch(ps5!.name, /Pro|Slim|Digital/);
assert.match(findProductByNameOrId(catalog, 'PlayStation 5 Pro')!.name, /PlayStation 5 Pro/);
assert.match(findProductByNameOrId(catalog, 'ps5 pro')!.name, /PlayStation 5 Pro/);
assert.doesNotMatch(findProductByNameOrId(catalog, 'ps5')!.name, /Pro/);

// Spoken spellings still reach the exact tier.
const spoken = compare('ayfon 18 pro maks ile samsun s26 ultra karşılaştır');
assert.ok(spoken.ok, spoken.message);
assert.match(spoken.data!.products[0].name, /iPhone 18 Pro Max/);
assert.match(spoken.data!.products[1].name, /Galaxy S26 Ultra/);

// Three products are all reported to the caller; none is dropped silently.
assert.equal(tryExtractComparisonFromMessage('iPhone 18 Pro, Galaxy S26 Ultra ve Xiaomi 17 Ultra karşılaştır')?.length, 3);
assert.equal(tryExtractComparisonFromMessage('iphone 17 pro max, s26 ultra ve xiaomi 15 ultra hangisi daha iyi')?.length, 3);
assert.equal(tryExtractComparisonFromMessage('iPhone 18 Pro ile iPhone 17 Pro karşılaştır')?.length, 2);

// A family without its size is offered, not guessed.
const tv = compare('LG OLED65G6 ile Samsung S95H karşılaştır');
assert.equal(tv.ok, false);
assert.match(tv.message!, /Samsung 65S95H/);

// Unknown products fail closed; a missing base model lists the tiers that exist.
const unknown = compare('Nokia 3310 ile iPhone 18 karşılaştır');
assert.equal(unknown.ok, false);
if (!has(/iPhone 18 \(/)) assert.match(unknown.message!, /iPhone 18 Pro/);

// Units, sizes and years are not model numbers.
const iphone = catalog.find(p => /^Apple iPhone 17 Pro Max \(256 GB\)/.test(p.name))!;
assert.equal(conflictsWithNamedIdentity('iphone 17 pro max 256 gb', iphone), false);
assert.equal(conflictsWithNamedIdentity('iphone 17 pro max 5g 2025', iphone), false);
assert.equal(conflictsWithNamedIdentity('iphone 16 pro max', iphone), true);
assert.equal(conflictsWithNamedIdentity('iphone 17 pro max ultra', iphone), true);
assert.equal(conflictsWithNamedIdentity('galaxy z fold 6', { name: 'Samsung Galaxy Z Fold6 (256 GB)' }), false);
assert.equal(conflictsWithNamedIdentity('roborock s8+', { name: 'Roborock S8+ Robot Süpürge' }), false);
assert.equal(conflictsWithNamedIdentity('xbox series x', { name: 'SteelSeries Arctis Nova Pro Wireless Xbox / PC Kulaklık' }), true);

// Existing pairs keep resolving.
for (const [prompt, first, second] of [
  ['iPhone 18 Pro ile iPhone 17 Pro karşılaştır', /iPhone 18 Pro \(/, /iPhone 17 Pro \(/],
  ['Samsung Galaxy S26 Ultra ile Xiaomi 17 Ultra karşılaştır', /Galaxy S26 Ultra/, /Xiaomi 17 Ultra/],
  ['Dyson V15 ile Roborock S8+ karşılaştır', /Dyson V15/, /Roborock S8\+/],
  ['iPad Pro M5 ile OnePlus Pad 3 Pro karşılaştır', /iPad Pro .*M5/, /OnePlus Pad 3 Pro/],
  ['Sony WH-1000XM5 ile Sony WH-1000XM4 karşılaştır', /WH-1000XM5/, /WH-1000XM4/],
] as const) {
  const result = compare(prompt);
  assert.ok(result.ok, `${prompt}: ${result.message}`);
  assert.match(result.data!.products[0].name, first, prompt);
  assert.match(result.data!.products[1].name, second, prompt);
}

assert.equal(JSON.stringify(catalog), before);
console.log('PASS: no neighbouring-generation substitution, exact tier kept, console is not a headset, spoken spellings, three-product list preserved, nearest records offered, units are not model numbers, unchanged catalog');
