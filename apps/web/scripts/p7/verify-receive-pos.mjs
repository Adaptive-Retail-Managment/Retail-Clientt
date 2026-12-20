import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const creds = JSON.parse(readFileSync('C:/Users/HP/AppData/Local/Temp/p7-creds.json', 'utf8'));
const API = 'http://localhost:4000/api/v1';
const results = {};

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

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'api'));
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

await page.goto('http://localhost:5175/login', { waitUntil: 'domcontentloaded' });
await page.fill('input[name="email"]', creds.email);
await page.fill('input[name="password"]', creds.password);
await page.locator('button[type="submit"]').click();
await page.waitForURL('**/app**', { timeout: 30000 });
await page.waitForLoadState('networkidle');
log('logged in');

async function selectBusiness(name) {
  const sel = page.locator('#business-select');
  try {
    await sel.waitFor({ state: 'visible', timeout: 8000 });
  } catch {
    await page.goto('http://localhost:5175/app', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);
    await sel.waitFor({ state: 'visible', timeout: 30000 });
  }
  const has = await sel.locator('option', { hasText: name }).count();
  if (!has) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sel.waitFor({ state: 'visible', timeout: 30000 });
  }
  await sel.selectOption({ label: name });
  await page.waitForTimeout(1800);
}

const KEYS = (process.env.ONLY ?? 'GROCERY,FASHION,PHARMACY,COSMETICS').split(',');
for (const key of KEYS) {
  const biz = creds.businesses[key];
  const label = key.toLowerCase();
  try {
    // find the product created earlier (latest ACTIVE product)
    const list = await apiGet(`/businesses/${biz.id}/products?status=ACTIVE&page=1&pageSize=50`);
    // prefer the one we created this session — pick last created
    const created = [...list.items].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    )[0];
    const p = created;
    const variantId = p.variants?.[0]?.id;
    log(`${key} product:`, p.name, p.id, 'variant:', variantId);
    results[key] = { productId: p.id, productName: p.name, sku: p.sku, variantId };

    await selectBusiness(`P7 ${key}`);

    // zero-stock proof on detail page
    await page.goto(`http://localhost:5175/app/products/${p.id}`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForTimeout(1500);
    await shot(`${label}-12-detail`);

    // receiving via deep link
    await page.goto(
      `http://localhost:5175/app/inventory/receiving?productId=${p.id}${variantId ? `&variantId=${variantId}` : ''}`,
      { waitUntil: 'domcontentloaded' },
    );
    // poll for the dialog (products/profile/records load async)
    const del = page.locator('input[aria-label="Delivered"]').first();
    let opened = false;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(1200);
      if (await del.count()) {
        opened = true;
        break;
      }
    }
    await shot(`${label}-05-receiving`);
    if (!opened) throw new Error('receiving dialog did not open');
    await del.fill('24');
    await page.locator('input[aria-label="Expected"]').first().fill('24');
    await page.locator('input[aria-label^="Unit cost"]').first().fill('80');
    await page.locator('input[aria-label^="Batch / lot"]').first().fill(`LOT-P7-${key}`);
    const presetVal = await page
      .locator('select[aria-label]')
      .first()
      .inputValue()
      .catch(() => 'n/a');
    log(`${key} receiving preset:`, presetVal);
    await shot(`${label}-06-receiving-filled`);
    await page.getByRole('button', { name: /record delivery/i }).click();
    await page.waitForTimeout(3500);
    await shot(`${label}-07-receiving-done`);

    // balance via API
    const bal = await apiGet(`/businesses/${biz.id}/inventory/balances?branchId=${biz.branch}`);
    results[key].balances = bal;
    const total = (Array.isArray(bal) ? bal : (bal.items ?? [])).reduce(
      (s, b) => s + Number(b.quantityOnHand ?? b.onHand ?? 0),
      0,
    );
    results[key].onHand = total;
    log(`${key} onHand after receive:`, total);

    // stock page
    await page.goto('http://localhost:5175/app/inventory/stock', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    await shot(`${label}-08-stock`);

    // products list
    await page.goto('http://localhost:5175/app/products', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    await shot(`${label}-09-products`);

    // POS
    await page.goto('http://localhost:5175/pos', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    const registerBtn = page.getByRole('button', { name: /open register/i });
    if (await registerBtn.count()) {
      await registerBtn.first().click();
      await page.waitForTimeout(1500);
      const num = page.locator('input[type="number"]').first();
      if (await num.count()) await num.fill('500');
      await page.screenshot({ path: `${OUT}/${label}-10a-register.png`, fullPage: true });
      const confirm = page.getByRole('button', { name: /open register|confirm|charge/i }).last();
      await confirm.click().catch((e) => log('confirm click fail', e.message));
      await page.waitForTimeout(2500);
    }
    await shot(`${label}-10-pos`);
    const search = page.locator('input[type="search"], input[placeholder*="Search"]').first();
    if (await search.count()) {
      await search.fill(p.name.split(' ')[0]);
      await page.waitForTimeout(1500);
      await shot(`${label}-11-pos-search`);
      const bodyTxt = await page.locator('body').innerText();
      results[key].posVisible = bodyTxt.includes(p.name);
      results[key].posSnippet = bodyTxt.match(
        new RegExp(`${p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*`),
      )?.[0];
    }
    log(`${key} done — posVisible:`, results[key].posVisible);
  } catch (e) {
    log(`${key} FAILED:`, e.message.split('\n')[0]);
    await shot(`${label}-FAIL`);
    results[key] = { ...(results[key] ?? {}), error: e.message.split('\n')[0] };
  }
}
writeFileSync(`${OUT}/results2.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
await browser.close();
