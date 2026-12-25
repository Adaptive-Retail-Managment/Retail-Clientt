#!/usr/bin/env node
/**
 * i18n completeness audit (P10).
 *
 * Verifies that every locale dictionary covers the full English key set —
 * missing keys are reported per locale so partial translations are never
 * silently presented as complete. Also checks the industry catalogue-label
 * dictionaries under features/catalog/lib/.
 *
 * Usage: node scripts/check-i18n.mjs [--strict]
 *   --strict exits 1 when any locale is incomplete (CI mode).
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const I18N_DIR = join(root, 'src/lib/i18n');
const CAT_DIR = join(root, 'src/features/catalog/lib');
const strict = process.argv.includes('--strict');

const KEY_RE = /^\s*'([A-Za-z0-9_.]+)':/gm;

function keysOf(file) {
  const src = readFileSync(file, 'utf8');
  const keys = new Set();
  let m;
  KEY_RE.lastIndex = 0;
  while ((m = KEY_RE.exec(src))) keys.add(m[1]);
  return keys;
}

function report(title, enKeys, localeFiles, extract = keysOf) {
  console.log(`\n== ${title} ==`);
  console.log(`en: ${enKeys.size} keys`);
  let incomplete = 0;
  for (const [locale, file] of localeFiles) {
    const keys = extract(file);
    const missing = [...enKeys].filter((k) => !keys.has(k));
    const extra = [...keys].filter((k) => !enKeys.has(k) && locale !== 'en');
    const pct = ((enKeys.size - missing.length) / enKeys.size) * 100;
    console.log(
      `  ${locale}: ${keys.size} keys — ${missing.length} missing (${pct.toFixed(1)}% coverage)` +
        (extra.length ? `, ${extra.length} extra` : ''),
    );
    if (missing.length) {
      incomplete++;
      const shown = missing.slice(0, 10).join(', ');
      console.log(`    missing e.g.: ${shown}${missing.length > 10 ? ' …' : ''}`);
    }
  }
  return incomplete;
}

// --- Main UI dictionaries ---------------------------------------------------
const mainEn = keysOf(join(I18N_DIR, 'en.ts'));
const mainLocales = readdirSync(I18N_DIR)
  .filter((f) => /^[a-z]{2}\.ts$/.test(f) && f !== 'en.ts')
  .map((f) => [f.replace('.ts', ''), join(I18N_DIR, f)]);
const mainIncomplete = report('UI dictionaries (src/lib/i18n)', mainEn, [
  ['en', join(I18N_DIR, 'en.ts')],
  ...mainLocales,
]);

// --- Catalogue label dictionaries -------------------------------------------
// Nested objects: count leaf "key": "value" pairs per section file.
const CAT_KEY_RE = /^\s*(?:'([^']+)'|"([^"]+)"|([A-Za-z0-9_.-]+))\s*:/gm;
function catKeysOf(file) {
  const src = readFileSync(file, 'utf8');
  const keys = [];
  let m;
  CAT_KEY_RE.lastIndex = 0;
  while ((m = CAT_KEY_RE.exec(src))) keys.push(m[1] ?? m[2] ?? m[3]);
  // Structural keys (units/productTypes/attributes/options) inflate the
  // count equally for every locale, so parity comparison stays valid.
  return new Set(keys);
}

// Catalogue label files ship with the catalog feature; skip the section
// until they exist so this audit stays runnable on earlier branches.
const catEnFile = join(CAT_DIR, 'catalog-labels.en.ts');
let catIncomplete = 0;
if (existsSync(catEnFile)) {
  const catEn = catKeysOf(catEnFile);
  const catLocales = readdirSync(CAT_DIR)
    .filter((f) => /^catalog-labels\.[a-z]{2}\.ts$/.test(f) && !f.endsWith('.en.ts'))
    .map((f) => [f.match(/\.([a-z]{2})\.ts$/)[1], join(CAT_DIR, f)]);
  catIncomplete = report(
    'Catalogue labels (features/catalog/lib)',
    catEn,
    [['en', catEnFile], ...catLocales],
    catKeysOf,
  );
} else {
  console.log('\n== Catalogue labels (features/catalog/lib) ==');
  console.log('  skipped — catalog-labels.*.ts not present on this branch');
}

const totalIncomplete = mainIncomplete + catIncomplete;
console.log(
  totalIncomplete === 0
    ? '\nAll locales complete.'
    : `\n${totalIncomplete} locale file(s) incomplete.`,
);
if (strict && totalIncomplete > 0) process.exit(1);
