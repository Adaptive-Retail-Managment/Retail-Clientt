/**
 * Rendered viewport audit — Phase 6 QA.
 *
 * Drives the real app in system Chrome (via playwright-core, no bundled
 * browsers) across the required viewport widths, measures horizontal
 * overflow, captures screenshots and writes a JSON summary.
 *
 * Usage:  pnpm audit:viewports          (dev server must be running)
 *         AUDIT_BASE=http://localhost:5175 pnpm audit:viewports
 *         AUDIT_LOCALE=am pnpm audit:viewports   (Amharic pass)
 */
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const BASE = process.env.AUDIT_BASE ?? 'http://localhost:5175';
const LOCALE = process.env.AUDIT_LOCALE === 'am' ? 'am' : 'en';
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'viewport-audit');

const VIEWPORTS = [
  { name: '320', width: 320, height: 568 },
  { name: '375', width: 375, height: 812 },
  { name: '430', width: 430, height: 932 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1366', width: 1366, height: 768 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
];

const BUSINESSES = [
  {
    businessId: 'biz-demo-grocery',
    branchIds: ['br-demo-grocery-main', 'br-demo-grocery-bole'],
  },
  {
    businessId: 'biz-demo-fashion',
    branchIds: ['br-demo-fashion-main', 'br-demo-fashion-merkato'],
  },
  {
    businessId: 'biz-demo-pharmacy',
    branchIds: ['br-demo-pharmacy-main'],
  },
  {
    businessId: 'biz-demo-cosmetics',
    branchIds: ['br-demo-cosmetics-main', 'br-demo-cosmetics-bole'],
  },
];

function sessionSeed(role) {
  return `localStorage.setItem('arp.demo.session.v1', ${JSON.stringify(
    JSON.stringify({
      user: { id: 'demo-user', displayName: 'Demo User', email: 'demo@x.example' },
      memberships: BUSINESSES.map((b) => ({ ...b, role })),
      signedInAt: new Date().toISOString(),
    }),
  )});
  localStorage.setItem('arp.demo.workspace.v1', ${JSON.stringify(
    JSON.stringify({
      activeBusinessId: 'biz-demo-grocery',
      activeBranchId: 'br-demo-grocery-main',
    }),
  )});
  localStorage.setItem('arp.locale', ${JSON.stringify(JSON.stringify(LOCALE))});`;
}

const PUBLIC_PAGES = [
  { path: '/', name: 'landing' },
  { path: '/demo', name: 'demo-entry' },
  { path: '/login', name: 'login' },
  { path: '/register', name: 'register' },
  { path: '/onboarding', name: 'onboarding' },
  { path: '/status', name: 'status' },
];

const APP_PAGES = [
  { path: '/app', name: 'dashboard' },
  { path: '/app/products', name: 'products' },
  { path: '/app/products/new', name: 'product-new' },
  { path: '/app/products/categories', name: 'categories' },
  { path: '/app/inventory', name: 'inventory' },
  { path: '/app/inventory/stock', name: 'stock' },
  { path: '/app/inventory/stocktakes', name: 'stocktakes' },
  { path: '/app/purchasing', name: 'purchasing' },
  { path: '/app/purchasing/orders', name: 'purchase-orders' },
  { path: '/app/purchasing/suppliers', name: 'suppliers' },
  { path: '/app/sales', name: 'sales' },
  { path: '/app/reports', name: 'reports' },
  { path: '/app/reports/sales', name: 'report-sales' },
  { path: '/app/employees', name: 'employees' },
  { path: '/app/ai-insights', name: 'ai-insights' },
  { path: '/app/subscription', name: 'subscription' },
  { path: '/app/notifications', name: 'notifications' },
  { path: '/app/settings', name: 'settings' },
];

async function auditPage(page, entry) {
  await page.goto(`${BASE}${entry.path}`, { waitUntil: 'load' });
  // Let React hydrate, services seed IndexedDB and fonts settle.
  await page.waitForTimeout(1200);
  return page.evaluate(() => {
    const de = document.documentElement;
    const clientW = de.clientWidth;
    const overflowX = de.scrollWidth - clientW;
    const wide = [];
    if (overflowX > 1) {
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width > clientW + 1 && wide.length < 8) {
          const cls = typeof el.className === 'string' ? el.className.slice(0, 60) : '';
          wide.push(`${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} w=${Math.round(r.width)}`);
        }
      }
    }
    return {
      url: location.pathname,
      overflowX,
      scrollW: de.scrollWidth,
      clientW,
      wide,
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
    };
  });
}

const results = [];
mkdirSync(OUT_DIR, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });

for (const vp of VIEWPORTS) {
  for (const entry of PUBLIC_PAGES) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    const m = await auditPage(page, entry);
    const shot = join(OUT_DIR, `${LOCALE}-${entry.name}-${vp.name}.png`);
    await page.screenshot({ path: shot, fullPage: false });
    results.push({
      page: entry.name,
      viewport: vp.name,
      auth: 'public',
      locale: LOCALE,
      shot,
      ...m,
    });
    await context.close();
  }

  // Authenticated owner pass over the management workspace.
  const ownerContext = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  });
  await ownerContext.addInitScript(sessionSeed('owner'));
  const ownerPage = await ownerContext.newPage();
  for (const entry of APP_PAGES) {
    const m = await auditPage(ownerPage, entry);
    const shot = join(OUT_DIR, `${LOCALE}-${entry.name}-${vp.name}.png`);
    await ownerPage.screenshot({ path: shot, fullPage: false });
    results.push({
      page: entry.name,
      viewport: vp.name,
      auth: 'owner',
      locale: LOCALE,
      shot,
      ...m,
    });
  }
  await ownerContext.close();

  // Cashier pass: POS workspace + denied management route.
  const cashierContext = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  });
  await cashierContext.addInitScript(sessionSeed('cashier'));
  const cashierPage = await cashierContext.newPage();
  for (const entry of [
    { path: '/pos', name: 'pos' },
    { path: '/app', name: 'dashboard-cashier' },
    { path: '/app/products', name: 'products-denied-cashier' },
  ]) {
    const m = await auditPage(cashierPage, entry);
    const shot = join(OUT_DIR, `${LOCALE}-${entry.name}-${vp.name}.png`);
    await cashierPage.screenshot({ path: shot, fullPage: false });
    results.push({
      page: entry.name,
      viewport: vp.name,
      auth: 'cashier',
      locale: LOCALE,
      shot,
      ...m,
    });
  }
  await cashierContext.close();

  console.log(`viewport ${vp.name} done`);
}

await browser.close();

const overflows = results.filter((r) => r.overflowX > 1);
writeFileSync(
  join(OUT_DIR, `summary-${LOCALE}.json`),
  JSON.stringify({ base: BASE, locale: LOCALE, results, overflowCount: overflows.length }, null, 2),
);

console.log(`\n${results.length} page loads audited, ${overflows.length} with horizontal overflow`);
for (const o of overflows) {
  console.log(`  OVERFLOW ${o.page} @${o.viewport} (+${o.overflowX}px) ${o.wide.join(' | ')}`);
}
