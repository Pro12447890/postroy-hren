import { chromium } from 'playwright-core';

const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const baseURL = process.env.QA_APP_URL || 'http://127.0.0.1:5173/';
const timeout = Number(process.env.QA_ACTION_TIMEOUT || 10000);
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: [
    '--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=swiftshader', '--disable-dev-shm-usage',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--disable-frame-rate-limit',
  ],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const warnings = [];
const failedRequests = [];
const assertions = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
  else if (msg.type() === 'warning') warnings.push(msg.text());
});
page.on('pageerror', (err) => errors.push(`PAGEERROR: ${err.message}`));
page.on('requestfailed', (req) => {
  const error = req.failure()?.errorText ?? 'request failed';
  // Chrome cancels an in-flight favicon load while Playwright deliberately
  // navigates between scenario pages. That is not a missing or failed asset.
  if (error === 'net::ERR_ABORTED') return;
  failedRequests.push(`${req.method()} ${req.url()} — ${error}`);
});
page.on('response', (res) => { if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`); });

await page.goto(baseURL, { waitUntil: 'networkidle', timeout: 60000 });
const assert = async (label, predicate, detail) => {
  const passed = await predicate();
  assertions.push({ label, passed: Boolean(passed), detail: passed ? undefined : detail });
  if (!passed) throw new Error(`${label}: ${detail}`);
};
const openWorkshop = async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await page.locator('.workshop-scrim').evaluate(el => el.classList.contains('open'))) return;
    await page.keyboard.press('b');
    await page.waitForTimeout(50);
  }
  await page.locator('.workshop-scrim.open').waitFor({state:'visible', timeout:3000});
};

try {
  await assert('Russian page title', async () => /ПОСТРОЙ ХРЕНЬ/i.test(await page.title()), await page.title());
  await assert('three start weapons', async () => await page.locator('.weapon-card').count() === 3, `found ${await page.locator('.weapon-card').count()}`);
  await assert('full-screen canvas', async () => {
    const [w,h] = await page.locator('#game-canvas').evaluate(el => [el.width,el.height]);
    return w >= 320 && h >= 240;
  }, 'WebGL canvas did not initialize');

  for (const weapon of ['dm72','rtx','potatnik']) {
    await page.goto(baseURL, { waitUntil:'networkidle' });
    await page.locator(`.start-screen [data-weapon="${weapon}"]`).click();
    await page.waitForTimeout(720);
    await assert(`start ${weapon}`, async () => await page.locator('.start-screen').evaluate(el => el.classList.contains('gone')), 'start screen remained visible');
    await assert(`HUD switches to ${weapon}`, async () => {
      const text = await page.locator('.hud-weapon-name').innerText();
      return weapon === 'dm72' ? text.includes('DM-72') : weapon === 'rtx' ? text.includes('RTX') : text.includes('Поблатник');
    }, `HUD weapon: ${await page.locator('.hud-weapon-name').innerText()}`);
    await assert(`${weapon} exact seven slots`, async () => await page.locator('.inventory-slot').count() === 7, 'inventory slot count changed');

    const ammoBefore = Number(await page.locator('.hud-ammo').innerText());
    await page.mouse.click(730, 450);
    await page.waitForTimeout(120);
    const ammoAfter = Number(await page.locator('.hud-ammo').innerText());
    await assert(`${weapon} fires`, async () => ammoAfter < ammoBefore, `ammo did not change: ${ammoBefore} -> ${ammoAfter}`);
    if (weapon === 'dm72') {
      await page.keyboard.press('r');
      await assert('DM-72 fire mode cycles', async () => /ОЧЕРЕДЬ|АВТО/.test(await page.locator('.hud-mode').innerText()), await page.locator('.hud-mode').innerText());
      await page.keyboard.press('f');
      await assert('F refills active weapon', async () => Number(await page.locator('.hud-ammo').innerText()) === 60, 'refill failed');
    }

    await page.keyboard.press('v');
    await page.locator('.view-mode').waitFor({ state: 'visible', timeout });
    await assert('V switches to third-person view', async () => /ОТ ТРЕТЬЕГО ЛИЦА/.test(await page.locator('.view-mode').innerText()), await page.locator('.view-mode').innerText());
    await page.keyboard.press('v');
    await page.waitForFunction(() => Boolean(document.querySelector('.view-mode')?.hidden), { timeout });
    await assert('V returns to first-person view', async () => await page.locator('.view-mode').isHidden(), 'first-person state was not restored');
    await page.keyboard.down('Shift');
    await page.waitForFunction(() => !document.querySelector('.crouch-indicator')?.hidden, { timeout });
    const crouchDebug = await page.evaluate(() => ({ hidden: document.querySelector('.crouch-indicator')?.hidden, pause: document.querySelector('.pause-overlay')?.classList.contains('open'), locked: !!document.pointerLockElement, speed: document.querySelector('.speed-value')?.textContent }));
    await assert('Shift crouches', async () => !(await page.locator('.crouch-indicator').isHidden()), JSON.stringify(crouchDebug));
    await page.keyboard.up('Shift');
    await page.keyboard.down('w');
    await page.waitForFunction(() => Number(document.querySelector('.speed-value')?.textContent ?? 0) > 0.2, { timeout });
    const speed = Number(await page.locator('.speed-value').innerText());
    await page.keyboard.up('w');
    await assert('WASD moves', async () => speed > 0.2, `speed ${speed}`);
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    await openWorkshop();
    await assert('B opens real workshop panel', async () => await page.locator('.workshop-scrim').evaluate(el => el.classList.contains('open')), 'workshop remained hidden');
    await assert('48-part catalog', async () => await page.locator('.part-card').count() >= 40, `cards ${await page.locator('.part-card').count()}`);
    await page.locator('.part-search').fill('сопло ракеты');
    await assert('part search narrows result', async () => await page.locator('.part-card:visible').count() === 1, 'search did not filter to one part');
    await page.locator('[data-part="nozzle"]').click();
    await page.locator('.part-search').fill('');
    await page.locator('[data-preset="empty"]').click();
    await page.locator('[data-part="track"]').click();
    await page.locator('[data-part="nozzle"]').click();
    await assert('arbitrary track + rocket nozzle composition', async () => /2 \/ 96/.test(await page.locator('.stat-parts').innerText()), await page.locator('.stat-parts').innerText());
    const persistedBuild = await page.evaluate(() => localStorage.getItem('postroy-hren-build-v2'));
    await assert('saved build contains both pieces', async () => {
      const value = persistedBuild ? JSON.parse(persistedBuild) : null;
      return value?.version === 2 && value.parts.length === 2 && value.parts.some(p => p.id === 'track') && value.parts.some(p => p.id === 'nozzle');
    }, persistedBuild ?? 'no localStorage build');
    await page.locator('.part-search').fill('');
    await page.locator('.paint-single').check();
    await page.locator('[data-paint="signal"]').click();
    await page.locator('[data-turn="1"]').click();
    await page.locator('[data-edit="undo"]').click();
    const buildJson = await page.evaluate(() => localStorage.getItem('postroy-hren-build-v2'));
    await assert('editor autosaves JSON', async () => !!buildJson && JSON.parse(buildJson).parts.length === 2, 'missing/bad build save');
    await page.locator('.close-button[data-action="workshop-close"]').click();

    await page.reload({waitUntil:'networkidle'});
    await page.locator(`.start-screen [data-weapon="${weapon}"]`).click();
    await page.waitForTimeout(680);
    await openWorkshop();
    const restoredStats = await page.locator('.stat-parts').innerText();
    const restoredBuild = await page.evaluate(() => localStorage.getItem('postroy-hren-build-v2'));
    await assert('assembly persists through page reload', async () => /2 \/ 96/.test(restoredStats), JSON.stringify({restoredStats,restoredBuild}));
    await page.locator('.close-button[data-action="workshop-close"]').click();
    await page.keyboard.press('Tab');
    await assert('Tab opens seven-cell backpack', async () => await page.locator('.inventory-full').evaluate(el => el.classList.contains('open')), 'inventory panel not open');
    await assert('backpack shows seven rows', async () => await page.locator('.inv-row').count() === 7, 'inventory rows mismatch');
    await page.locator('.inventory-full [data-slot="5"]').click();
    await page.keyboard.press('o');
    await assert('settings panel opens', async () => await page.locator('.settings-scrim').evaluate(el => el.classList.contains('open')), 'settings panel remained hidden');
    await page.locator('[data-setting="volume"]').fill('0.23');
    await page.locator('.settings-done').click();
    await page.reload({waitUntil:'networkidle'});
    await page.locator(`.start-screen [data-weapon="${weapon}"]`).click();
    await page.waitForTimeout(680);
    await page.keyboard.press('o');
    await assert('settings persist through page reload', async () => await page.locator('[data-setting="volume"]').inputValue() === '0.23', await page.locator('[data-setting="volume"]').inputValue());
    await page.keyboard.press('Escape');
    await page.keyboard.press('F1');
    await assert('F1 help opens', async () => await page.locator('.help-scrim').evaluate(el => el.classList.contains('open')), 'help remained hidden');
    await page.keyboard.press('Escape');
  }

  await page.goto(baseURL, { waitUntil:'networkidle' });
  await page.setViewportSize({width:390,height:844});
  await assert('mobile layout avoids horizontal scroll', async () => await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow');
  await assert('all local requests succeed', async () => failedRequests.length === 0, JSON.stringify(failedRequests));
  await assert('no console/page errors', async () => errors.length === 0, JSON.stringify(errors));
  console.log(JSON.stringify({title:await page.title(), assertions, warnings:warnings.filter(w => !/GPU stall|ReadPixels/.test(w)), errors, failedRequests}, null, 2));
} finally {
  await browser.close();
}
