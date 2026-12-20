import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
await page.fill('input[name="email"]', creds.email);
await page.fill('input[name="password"]', creds.password);
await page.locator('button[type="submit"]').click();
await page.waitForURL('**/app**', { timeout: 20000 });
await page.goto('http://localhost:5175/app/products/new', { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);
// select first real template (skip custom item at index 0)
await page.locator('.catalog-picker__item').nth(1).click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/11-grocery-form.png`, fullPage: true });
// dump labels + input values
const fields = await page.locator('.field, .form-section').evaluateAll((els) =>
  els
    .map((el) => ({
      label: el.querySelector('.field__label, .form-section__title')?.textContent?.trim(),
      inputs: [...el.querySelectorAll('input,select,textarea')].map((i) => ({
        tag: i.tagName,
        type: i.type,
        name: i.name,
        value: i.value?.slice(0, 60),
        aria: i.getAttribute('aria-label'),
      })),
    }))
    .filter((f) => f.inputs.length || f.label),
);
console.log(JSON.stringify(fields, null, 1).slice(0, 6000));
await browser.close();
