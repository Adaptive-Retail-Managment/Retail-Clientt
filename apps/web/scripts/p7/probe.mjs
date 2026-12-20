import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => {
  localStorage.setItem('arp.mode.v1', 'api');
});
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') console.log('CONSOLE_ERR', m.text().slice(0, 200));
});
page.on('response', (r) => {
  if (r.status() >= 400) console.log('HTTP', r.status(), r.url());
});
await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
await page.screenshot({ path: `${OUT}/01-login.png` });
console.log('URL after load:', page.url());
const emailInput = page.locator('input[name="email"]');
console.log('email input count:', await emailInput.count());
if (await emailInput.count()) {
  await emailInput.fill(creds.email);
  await page.locator('input[name="password"]').fill(creds.password);
  const btns = await page.locator('button').allTextContents();
  console.log('buttons:', JSON.stringify(btns));
  await page.locator('button[type="submit"]').click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  console.log('URL after login:', page.url());
  await page.screenshot({ path: `${OUT}/02-after-login.png` });
  const bodyText = await page.locator('body').innerText();
  console.log('BODY:', bodyText.slice(0, 800));
}
await browser.close();
