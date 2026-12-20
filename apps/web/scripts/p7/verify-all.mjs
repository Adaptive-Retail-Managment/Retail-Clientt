import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const API = 'http://localhost:4000/api/v1';
const results = {};

// ---------- API helpers ----------
async function apiLogin() {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
  });
  return (await r.json()).accessToken;
}
const token = await apiLogin();
const apiGet = (p) =>
  fetch(`${API}${p}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
async function balances(biz, branch) {
  const b = await apiGet(`/businesses/${biz}/inventory/balances?branchId=${branch}`);
  return b;
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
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
  await page.waitForTimeout(1500);
}
async function fillByLabel(labelText, value) {
  const field = page
    .locator('.field', { has: page.locator('.field__label', { hasText: labelText }) })
    .first();
  await field.locator('input, select, textarea').first().fill(String(value));
}

async function industryFlow(key, idx) {
  const biz = creds.businesses[key];
  const label = key.toLowerCase();
  log(`=== ${key} ===`);
  await selectBusiness(`P7 ${key}`);

  // 1. Product creation — choose template
  await page.goto('http://localhost:5175/app/products/new', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await shot(`${label}-01-picker`);
  const items = page.locator('.catalog-picker__item');
  const tplText = await items.nth(1).innerText();
  const productName = tplText.split('\n')[0].trim();
  await items.nth(1).click();
  await page.waitForTimeout(1200);
  await shot(`${label}-02-form`);
  await fillByLabel('Cost price', 100 + idx);
  await fillByLabel('Selling price', 150 + idx * 10);
  await shot(`${label}-03-form-filled`);
  await page.getByRole('button', { name: /create product/i }).click();
  await page.waitForTimeout(3000);
  await shot(`${label}-04-saved`);
  const savedText = await page.locator('body').innerText();
  results[key] = { productName, zeroStockNote: /no stock was added/i.test(savedText) };
  log(`${key} created:`, productName);

  // 2. Receive stock via the deep-link action
  await page.getByRole('button', { name: /receive stock/i }).click();
  await page.waitForTimeout(2000);
  await shot(`${label}-05-receiving`);
  // dialog: fill delivered qty, unit cost, batch
  await page.locator('input[aria-label="Delivered"]').first().fill('24');
  await page.locator('input[aria-label="Expected"]').first().fill('24');
  await page.locator('input[aria-label^="Unit cost"]').first().fill('80');
  await page.locator('input[aria-label^="Batch / lot"]').first().fill(`LOT-P7-${key}`);
  const prodSelect = page.locator('select[aria-label]').first();
  log(`${key} receiving preset value:`, await prodSelect.inputValue().catch(() => 'n/a'));
  await shot(`${label}-06-receiving-filled`);
  await page.getByRole('button', { name: /record delivery/i }).click();
  await page.waitForTimeout(3000);
  await shot(`${label}-07-receiving-done`);

  // 3. Verify balance via API
  const bal = await balances(biz.id, biz.branch);
  const total = (Array.isArray(bal) ? bal : (bal.items ?? [])).reduce(
    (s, b) => s + Number(b.quantityOnHand ?? b.onHand ?? 0),
    0,
  );
  results[key].balanceAfterReceive = total;
  log(`${key} balance after receive:`, JSON.stringify(bal).slice(0, 300));

  // 4. Inventory stock page screenshot
  await page.goto('http://localhost:5175/app/inventory/stock', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await shot(`${label}-08-stock`);

  // 5. Product list — ID + SKU visible
  await page.goto('http://localhost:5175/app/products', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await shot(`${label}-09-products`);

  // 6. POS — product must appear (needs open register)
  await page.goto('http://localhost:5175/pos', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const registerBtn = page.getByRole('button', { name: /open register/i });
  if (await registerBtn.count()) {
    await registerBtn.first().click();
    await page.waitForTimeout(1200);
    // opening float dialog?
    const floatInput = page.locator('input[type="number"], input[inputmode="decimal"]').first();
    if (await floatInput.count()) await floatInput.fill('500');
    const confirm = page.getByRole('button', { name: /open register|confirm|charge/i }).last();
    await confirm.click().catch(() => {});
    await page.waitForTimeout(2000);
  }
  await shot(`${label}-10-pos`);
  // search for the product
  const search = page.locator('input[type="search"], input[placeholder*="Search"]').first();
  if (await search.count()) {
    await search.fill(productName.split(' ')[0]);
    await page.waitForTimeout(1200);
    await shot(`${label}-11-pos-search`);
    const bodyTxt = await page.locator('body').innerText();
    results[key].posVisible =
      bodyTxt.includes(productName) ||
      bodyTxt.toLowerCase().includes(productName.split(' ')[0].toLowerCase());
  }
  log(`${key} done`);
}

await login();
log('logged in');
for (let i = 0; i < 4; i++) {
  const key = ['GROCERY', 'FASHION', 'PHARMACY', 'COSMETICS'][i];
  try {
    await industryFlow(key, i);
  } catch (e) {
    log(`${key} FAILED:`, e.message);
    await shot(`${key.toLowerCase()}-FAIL`);
    results[key] = { error: e.message };
  }
}
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
