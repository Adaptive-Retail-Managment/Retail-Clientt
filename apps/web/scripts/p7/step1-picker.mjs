import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
page.on('response', (r) => {
  if (r.status() >= 400) console.log('HTTP', r.status(), r.url().slice(0, 140));
});
await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', creds.email);
await page.fill('input[name="password"]', creds.password);
await page.locator('button[type="submit"]').click();
await page.waitForURL('**/app**', { timeout: 20000 });
await page.waitForLoadState('networkidle');

// Select GROCERY business
const bizSelect = page.locator('select').first();
const labels = await bizSelect.locator('option').allTextContents();
console.log('business options:', JSON.stringify(labels));
await bizSelect.selectOption({ label: 'P7 GROCERY' });
await page.waitForTimeout(1500);

await page.goto('http://localhost:5175/app/products/new', { waitUntil: 'networkidle' });
await page.waitForTimeout(1000);
await page.screenshot({ path: `${OUT}/10-grocery-picker.png`, fullPage: true });
const bodyText = await page.locator('body').innerText();
console.log('PICKER BODY:', bodyText.slice(0, 1500));
// list picker items
const items = page.locator('.catalog-picker__item');
console.log('picker items:', await items.count());
for (let i = 0; i < Math.min(5, await items.count()); i++) {
  console.log(' item', i, JSON.stringify((await items.nth(i).innerText()).slice(0, 120)));
}
await browser.close();
