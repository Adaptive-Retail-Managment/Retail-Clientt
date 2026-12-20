import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
page.on('response', (r) => {
  if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(0, 160));
});
await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', creds.email);
await page.fill('input[name="password"]', creds.password);
await page.locator('button[type="submit"]').click();
await page.waitForURL('**/app**', { timeout: 30000 });
await page.locator('#business-select').selectOption({ label: 'P7 GROCERY' });
await page.waitForTimeout(1500);
await page.goto('http://localhost:5175/app/products/new', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
await page.locator('.catalog-picker__item').nth(1).click();
await page.waitForTimeout(1000);
const field = (t) =>
  page
    .locator('.field', { has: page.locator('.field__label', { hasText: t }) })
    .first()
    .locator('input')
    .first();
await field('Cost price').fill('200');
await field('Selling price').fill('250');
await page.getByRole('button', { name: /create product/i }).click();
await page.waitForTimeout(3000);
console.log('saved URL:', page.url());
const btn = page.getByRole('button', { name: /receive stock/i });
console.log('receive btn count:', await btn.count());
await btn.first().click();
await page.waitForTimeout(4000);
console.log('after click URL:', page.url());
await page.screenshot({ path: `${OUT}/debug-receiving.png`, fullPage: true });
// dump dialog state
const dlg = page.locator('.dialog, [role="dialog"], .inv-form');
console.log('dialog count:', await dlg.count());
const selects = await page
  .locator('select')
  .evaluateAll((els) =>
    els.map((e) => ({
      aria: e.getAttribute('aria-label'),
      id: e.id,
      value: e.value,
      opts: e.options.length,
    })),
  );
console.log('selects:', JSON.stringify(selects));
const inputs = await page
  .locator('input')
  .evaluateAll((els) =>
    els.map((e) => ({ aria: e.getAttribute('aria-label'), type: e.type, value: e.value })),
  );
console.log('inputs:', JSON.stringify(inputs.slice(0, 20)));
const bodyTxt = await page.locator('body').innerText();
console.log('BODY tail:', bodyTxt.slice(-1200));
await browser.close();
