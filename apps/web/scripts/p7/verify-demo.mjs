import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'C:/Users/HP/Desktop/Adaptive Retail Managment/p7-screenshots';
mkdirSync(OUT, { recursive: true });
const results = { demo: {} };

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => localStorage.setItem('arp.mode.v1', 'demo'));
const page = await ctx.newPage();
page.setDefaultTimeout(30000);

// /demo in demo mode shows role cards
await page.goto('http://localhost:5175/demo', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/demo-01-gateway.png`, fullPage: true });
results.demo.gatewayText = (await page.locator('body').innerText()).slice(0, 300);

// Enter as owner (first role card button)
const enterBtn = page.locator('.dm-role-card button').first();
await enterBtn.waitFor({ state: 'visible', timeout: 15000 });
await enterBtn.click();
await page.waitForURL('**/app**', { timeout: 20000 });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/demo-02-dashboard.png`, fullPage: true });
results.demo.afterEnterUrl = page.url();
results.demo.dashboardText = (await page.locator('body').innerText()).slice(0, 300);

// Products page in demo mode
await page.goto('http://localhost:5175/app/products', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/demo-03-products.png`, fullPage: true });
results.demo.productsText = (await page.locator('body').innerText()).slice(0, 400);

// Receiving page in demo mode
await page.goto('http://localhost:5175/app/inventory/receiving', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/demo-04-receiving.png`, fullPage: true });
results.demo.receivingText = (await page.locator('body').innerText()).slice(0, 300);

await browser.close();
writeFileSync(`${OUT}/results-demo.json`, JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
