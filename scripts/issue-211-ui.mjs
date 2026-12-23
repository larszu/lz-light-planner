// Browser regression for #211. Start npm run dev; optionally pass its URL.
// Uses the actual App and ScheduleDialog mounted with the existing synthetic rig.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Playwright is a separate optional browser-test dependency (not bundled).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
import { basisUrl } from './dev-server.mjs';

const base = basisUrl();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[aria-label="Settings"],button[aria-label="Einstellungen"]', { state: 'visible', timeout: 60000 });
  const button = 'button[aria-label="Settings"],button[aria-label="Einstellungen"]';
  for (let i = 0; i < 3; i++) {
    await page.click(button);
    await page.waitForSelector('.settings-modal', { state: 'visible' });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.settings-modal', { state: 'hidden' });
  }
  console.log('Settings close on the first Escape, repeatedly, in the actual app.');

  await page.goto(base + '/schedule-harness.html', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.tool-nav button', { state: 'visible' });
  const clickTab = (name) => page.evaluate((name) => {
    const button = [...document.querySelectorAll('.tool-nav button')].find((b) => b.textContent.trim() === name);
    if (!button) throw Error('Missing tab: ' + name);
    button.click();
  }, name);
  await clickTab('Export');
  await page.waitForFunction(() => /2 fixtures share a channel|2 Leuchten.{0,80}(Kanal|Kanäle)/.test(document.querySelector('.tool-content').innerText));
  const papers = await page.evaluate(() => [...document.querySelectorAll('.tool-nav button')].find((b) => /^(Paperwork|Papiere)$/.test(b.textContent.trim())).textContent.trim());
  await clickTab(papers);
  await page.waitForFunction((name) => document.querySelector('.tool-nav button.on')?.textContent.trim() === name, papers);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction((name) => document.querySelector('.tool-nav button.on')?.textContent.trim() === name, papers);
  assert.equal(await page.evaluate(() => localStorage.getItem('lp-tool-tab')), 'papers');
  assert.deepEqual(errors, []);
  console.log('MVR duplicate warning visible for both fixtures; Paperwork tab persists on remount.');
} finally {
  await browser.close();
}
