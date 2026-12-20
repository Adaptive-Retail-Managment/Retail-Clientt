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
  if (r.url().includes('/api/')) console.log('API', r.status(), r.url().slice(22, 140));
});
await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', creds.email);
await page.fill('input[name="password"]', creds.password);
await page.locator('button[type="submit"]').click();
await page.waitForURL('**/app**', { timeout: 30000 });
await page.locator('#business-select').selectOption({ label: 'P7 GROCERY' });
await page.waitForTimeout(1500);
await page.goto(
  'http://localhost:5175/app/inventory/receiving?productId=01a29324-738b-70e3-9e80-6e5c725c0963&variantId=01a29324-739c-7461-b17b-ee2140edee83',
  { waitUntil: 'networkidle' },
);
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(1500);
  const n = await page.locator('.inv-form').count();
  console.log(`t+${(i + 1) * 1.5}s dialog forms:`, n, 'url:', page.url());
  if (n) break;
}
await page.screenshot({ path: `${OUT}/debug2-receiving.png`, fullPage: true });
const bodyTxt = await page.locator('body').innerText();
console.log('BODY tail:', bodyTxt.slice(-900));
await browser.close();
