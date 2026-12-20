import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';

const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
page.setDefaultTimeout(25000);

const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function login() {
  await page.goto('http://localhost:5175/login', { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', creds.email);
  await page.fill('input[name="password"]', creds.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/app**', { timeout: 30000 });
  await page.waitForLoadState('networkidle');
}

async function selectBusiness(name) {
  await page.locator('#business-select').selectOption({ label: name });
  await page.waitForTimeout(1200);
}

async function pickFirstTemplate() {
  // .catalog-picker__item index 0 is "Create custom product"; 1 is first template
  const items = page.locator('.catalog-picker__item');
  const n = await items.count();
  if (n < 2) throw new Error('no templates in picker');
  const text = await items.nth(1).innerText();
  await items.nth(1).click();
  await page.waitForTimeout(1200);
  return text.split('\n')[0];
}

async function fillByLabel(labelText, value) {
  const field = page
    .locator('.field', { has: page.locator('.field__label', { hasText: labelText }) })
    .first();
  await field.locator('input, select, textarea').first().fill(String(value));
}

async function fillPrices(cost, price) {
  await fillByLabel('Cost price', cost);
  await fillByLabel('Selling price', price);
}

async function createProduct(businessKey, label, cost, price) {
  await selectBusiness(`P7 ${businessKey}`);
  await page.goto('http://localhost:5175/app/products/new', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await shot(`${label}-01-picker`);
  const tplName = await pickFirstTemplate();
  log(`${label} template:`, tplName);
  await shot(`${label}-02-form`);
  await fillPrices(cost, price);
  await shot(`${label}-03-form-filled`);
  await page.getByRole('button', { name: /create product/i }).click();
  await page.waitForTimeout(2500);
  await shot(`${label}-04-saved`);
  const body = await page.locator('body').innerText();
  log(
    `${label} saved screen snippet:`,
    body
      .slice(body.indexOf('Product created'), body.indexOf('Product created') + 300)
      .replace(/\n+/g, ' | '),
  );
  return { tplName };
}

await login();
log('logged in');
await createProduct('GROCERY', 'grocery', 200, 250);
await browser.close();
