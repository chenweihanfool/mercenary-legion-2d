import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

function parseArgs(argv) {
  const args = {
    url: 'http://localhost:4173/',
    out: path.resolve('playtest_output'),
    version: 'v0.12.1',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) {
      args.url = argv[++i];
    } else if (a === '--out' && argv[i + 1]) {
      args.out = path.resolve(argv[++i]);
    } else if (a === '--version' && argv[i + 1]) {
      args.version = argv[++i];
    }
  }
  return args;
}

const TEST_SAVE_STATE = {
  gold: 99999,
  wood: 9999,
  crystal: 999,
  reputation: 500,
  systemTalent: 'goddess_charm',
  buildings: {
    lord_hall: 6,
    resource_mill: 3,
    goddess_tavern: 3,
    war_academy: 3,
  },
  systemLogs: ['[Playtest] Full 3D hero + soldier legion loaded'],
  clearedQuests: [],
  heroes: [
    { id: 'valkyrie', level: 5, exp: 0, deployed: true },
    { id: 'mage', level: 5, exp: 0, deployed: false },
    { id: 'archer', level: 5, exp: 0, deployed: true },
    { id: 'knight', level: 5, exp: 0, deployed: true },
    { id: 'priest', level: 5, exp: 0, deployed: false },
    { id: 'assassin', level: 5, exp: 0, deployed: false },
    { id: 'frost', level: 5, exp: 0, deployed: false },
    { id: 'samurai', level: 5, exp: 0, deployed: false },
    { id: 'dancer', level: 5, exp: 0, deployed: true },
    { id: 'gunner', level: 5, exp: 0, deployed: true },
  ],
  soldiers: {
    shield: 20,
    spear: 20,
    sword: 20,
    cavalry: 20,
    archer: 20,
  },
  maxSquadSoldiers: 60,
  unlockedSquads: 3,
  maxUnitsPerSquad: 20,
  squads: [
    {
      id: 0,
      name: '第一先鋒隊（中路）',
      lane: 'mid',
      heroIds: ['dancer', 'knight'],
      soldierType: 'cavalry',
      soldierCount: 6,
    },
    {
      id: 1,
      name: '第二突擊隊（上路）',
      lane: 'top',
      heroIds: ['archer', 'gunner'],
      soldierType: 'shield',
      soldierCount: 6,
    },
    {
      id: 2,
      name: '第三援護隊（下路）',
      lane: 'bot',
      heroIds: ['valkyrie'],
      soldierType: 'archer',
      soldierCount: 6,
    },
  ],
};

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.out, { recursive: true });

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const loadedModelUrls = new Set();
  const loadedL2dUrls = new Set();
  let manifestLoaded = false;

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push({ text: msg.text(), location: msg.location() });
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('requestfailed', (req) => {
    failedRequests.push({
      url: req.url(),
      reason: req.failure()?.errorText || 'requestfailed',
    });
  });
  page.on('response', (res) => {
    const url = res.url();
    const status = res.status();
    const ct = (res.headers()['content-type'] || '').toLowerCase();
    const isAssetUrl = /\.(glb|webp|png|jpg|jpeg|svg|wasm|json)(\?|$)/i.test(url);
    if (status >= 400) {
      failedRequests.push({ url, status });
    } else if (isAssetUrl && ct.includes('text/html')) {
      failedRequests.push({ url, status, reason: 'spa-html-fallback-for-missing-asset' });
    } else if (status === 200 || status === 304) {
      if (url.endsWith('manifest.json')) manifestLoaded = true;
      if (url.endsWith('.glb')) loadedModelUrls.add(url);
      if (url.includes('_l2d.webp')) loadedL2dUrls.add(url);
    }
  });

  await page.goto(opts.url, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(800);

  const bodyText = await page.locator('body').innerText();
  const hasVersion = bodyText.includes(opts.version);

  // Inject test legion save into localStorage so all newly added 3D heroes and soldiers deploy immediately
  await page.evaluate((save) => {
    localStorage.setItem('mercenary_legion_save_v1', JSON.stringify(save));
  }, TEST_SAVE_STATE);

  await page.reload({ waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(1000);

  const shotLobby = path.join(opts.out, '01_lobby.png');
  await page.screenshot({ path: shotLobby });

  // Open Hero roster tab and scroll through all 10 Live2D hero cards
  const heroTab = page.locator('button.nav-tab', { hasText: '女神戰隊' }).first();
  if (await heroTab.count()) {
    await heroTab.click();
    await page.waitForTimeout(900);
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(700);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
  }
  const shotTavern = path.join(opts.out, '01b_tavern_heroes.png');
  await page.screenshot({ path: shotTavern });

  let shotHeroDetail = null;
  const detailBtn = page.locator('button[aria-label^="查看"]').first();
  if (await detailBtn.count()) {
    await detailBtn.click();
    await page.waitForTimeout(800);
    shotHeroDetail = path.join(opts.out, '01c_hero_detail_l2d.png');
    await page.screenshot({ path: shotHeroDetail });
    await page.locator('button[aria-label="關閉角色詳情"]').click();
    await page.waitForTimeout(300);
  }

  const questTab = page.locator('button.nav-tab', { hasText: '領地擴張出征' }).first();
  if (await questTab.count()) {
    await questTab.click();
    await page.waitForTimeout(400);
  }

  // Launch first quest battle
  const deployBtn = page.locator('button', { hasText: /出征佔領據點|強行出征/ }).first();
  await deployBtn.waitFor({ state: 'visible', timeout: 10000 });
  await deployBtn.click();

  // Wait for 3D scene and GLB models + animations to settle
  await page.waitForTimeout(4000);

  // Switch camera angle if button exists ("俯視沙盤" <-> "貼地寫實")
  const camBtn = page.locator('button', { hasText: /俯視沙盤|貼地寫實/ }).first();
  if (await camBtn.count()) {
    await camBtn.click();
    await page.waitForTimeout(800);
  }

  const shotPlanning = path.join(opts.out, '02_battle_planning.png');
  await page.screenshot({ path: shotPlanning });

  // Start battle
  const startBtn = page.locator('button', { hasText: '全軍出擊' }).first();
  await startBtn.waitFor({ state: 'visible', timeout: 10000 });
  await startBtn.click();

  // Let battle engage, then test live squad selection, horn order (Q), stance switch, and right-click rally
  await page.waitForTimeout(2200);
  const firstLiveSquad = page.locator('.squad-live-card').first();
  if (await firstLiveSquad.count()) {
    await firstLiveSquad.click();
    await page.waitForTimeout(250);
  }
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(350);

  const canvasBox = await page.locator('.battle-canvas-wrap').first().boundingBox();
  if (canvasBox) {
    await page.mouse.click(
      canvasBox.x + canvasBox.width * 0.55,
      canvasBox.y + canvasBox.height * 0.52,
      { button: 'right' }
    );
  }

  await page.waitForTimeout(2600);

  const shotCombat = path.join(opts.out, '03_battle_combat.png');
  await page.screenshot({ path: shotCombat });

  // Verify Canvas is rendered with non-zero bounding box
  const canvasInfo = await page.evaluate(() => {
    const canvases = Array.from(document.querySelectorAll('canvas'));
    return canvases.map((c) => {
      const r = c.getBoundingClientRect();
      return { width: r.width, height: r.height };
    });
  });

  await browser.close();

  const report = {
    url: opts.url,
    expectedVersion: opts.version,
    hasVersion,
    manifestLoaded,
    glbLoadedCount: loadedModelUrls.size,
    l2dLoadedCount: loadedL2dUrls.size,
    canvasInfo,
    consoleErrors,
    pageErrors,
    failedRequests,
    screenshots: [shotLobby, shotTavern, shotHeroDetail, shotPlanning, shotCombat].filter(Boolean),
  };

  console.log(JSON.stringify(report, null, 2));

  const ok =
    hasVersion &&
    manifestLoaded &&
    loadedModelUrls.size >= 15 &&
    loadedL2dUrls.size >= 10 &&
    canvasInfo.some((c) => c.width > 200 && c.height > 200) &&
    consoleErrors.length === 0 &&
    pageErrors.length === 0 &&
    failedRequests.length === 0;

  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
