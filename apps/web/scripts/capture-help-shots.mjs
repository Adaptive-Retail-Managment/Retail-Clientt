// One-off screenshot capture for Help Center tutorial images.
// Runs against the Vite dev server in demo mode (local IndexedDB seed).
// Usage: node scripts/capture-help-shots.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'help', 'tutorials');
mkdirSync(outDir, { recursive: true });

const BASE = process.env.HELP_SHOT_BASE ?? 'http://localhost:5175';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--hide-scrollbars'],
  });
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);

  // --- Enter demo mode as OWNER ---
  await page.goto(`${BASE}/demo`, { waitUntil: 'domcontentloaded' });
  const gateway = page.getByRole('button', { name: 'Try Demo Mode' });
  if (await gateway.count()) {
    await gateway.first().click();
    await page.waitForLoadState('domcontentloaded');
  }
  // Role grid: first card is Owner.
  const enterBtns = page.getByRole('button', { name: 'Enter demo workspace' });
  await enterBtns.first().waitFor({ state: 'visible' });
  await enterBtns.first().click();
  await page.waitForURL(/\/app/, { timeout: 30000 });
  await sleep(1500);

  const shot = async (name, route, { wait, click, settle = 900 } = {}) => {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    if (wait) await page.waitForSelector(wait, { timeout: 20000 }).catch(() => {});
    await sleep(settle);
    if (click) {
      for (const sel of [].concat(click)) {
        const el = page.locator(sel).first();
        if (await el.count()) {
          await el.click().catch(() => {});
          await sleep(900);
        }
      }
    }
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log('shot', name);
  };

  await shot('dashboard', '/app', { wait: '[data-tour="dash-summary"], main' });
  await shot('context-switcher', '/app', {
    wait: 'main',
    click: ['[data-tour="context-switcher"]', '[data-tour="topbar-help"]'],
    settle: 600,
  });
  // The switcher click may have opened a popover; reload for a clean shot.
  await shot('products-catalogue', '/app/products-inventory/catalogue', {
    wait: 'main table, main [class*="catalog"], main',
  });
  await shot('categories', '/app/products-inventory/catalogue/categories', { wait: 'main' });
  await shot('product-import', '/app/products-inventory/catalogue/import', { wait: 'main' });
  await shot('product-form', '/app/products-inventory/catalogue/new', { wait: 'main form, main' });
  await shot('stock-ops', '/app/products-inventory/stock', { wait: 'main' });
  await shot('receiving', '/app/products-inventory/receiving', {
    wait: '[data-tour="recv-form"], main',
  });
  await shot('opening-stock', '/app/products-inventory/adjustments', {
    wait: '[data-tour="adj-form"], main',
  });
  await shot('transfers', '/app/products-inventory/transfers', {
    wait: '[data-tour="xfer-form"], main',
  });
  await shot('stock-counts', '/app/products-inventory/stocktakes', { wait: 'main' });
  await shot('movements', '/app/products-inventory/movements', {
    wait: '[data-tour="mov-list"], main',
  });
  await shot('money-management', '/app/expenses', { wait: 'main' });
  await shot('expense-form', '/app/expenses', {
    wait: 'main',
    click: ['[data-tour="mm-card-expenses"]'],
  });
  await shot('supplier-payments', '/app/expenses', {
    wait: 'main',
    click: ['[data-tour="mm-card-suppliers"]'],
  });
  await shot('cash-book', '/app/expenses', {
    wait: 'main',
    click: ['[data-tour="mm-card-cash"]'],
  });
  await shot('employees', '/app/branches?panel=employees', { wait: 'main' });
  await shot('branches', '/app/branches?panel=branches', { wait: 'main' });
  await shot('roles-access', '/app/branches?panel=roles', { wait: 'main' });
  await shot('pos', '/pos', { wait: 'main', settle: 1500 });
  // Add first catalog item to cart for the checkout shot.
  await page.goto(`${BASE}/pos`, { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  const addBtn = page
    .locator('[data-tour="pos-catalog"] button, [data-tour="pos-catalog"] [role="button"]')
    .first();
  if (await addBtn.count()) await addBtn.click().catch(() => {});
  await sleep(800);
  await page.screenshot({ path: join(outDir, 'pos-cart.png') });
  console.log('shot pos-cart');
  await shot('sales-history', '/app/sales', { wait: 'main' });
  await shot('reports', '/app/reports', { wait: 'main' });
  await shot('report-sales', '/app/reports?viewer=sales', { wait: 'main', settle: 1500 });
  await shot('report-inventory', '/app/reports?viewer=inventory', { wait: 'main', settle: 1500 });
  await shot('report-financial', '/app/reports?viewer=financial', { wait: 'main', settle: 1500 });
  await shot('ai-insights', '/app/reports?viewer=ai', { wait: 'main', settle: 1500 });
  await shot('subscription', '/app/subscription', { wait: 'main' });

  await browser.close();
  console.log('done ->', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
