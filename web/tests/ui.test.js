// Drives the web viewer in a real Chromium at iPhone dimensions and asserts the
// UI actually works. Map tiles are blocked in this sandbox, so tile requests are
// stubbed with a flat colour — everything else is the real app.

const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.PF_SHOTS || path.join(__dirname, 'screenshots');
const PORT = Number(process.env.PF_PORT || 8099);

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// 1x1 grey PNG standing in for a map tile.
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await new Promise((r) => server.listen(PORT, r));

  // PF_CHROMIUM lets a container point at a pre-installed browser instead of
  // the one `npx playwright install` would download.
  const browser = await chromium.launch({
    ...(process.env.PF_CHROMIUM ? { executablePath: process.env.PF_CHROMIUM } : {}),
    args: ['--no-sandbox'],
  });
  const failures = [];
  const consoleErrors = [];

  const check = (name, ok, detail = '') => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
    if (!ok) failures.push(name);
  };

  for (const scheme of ['light', 'dark']) {
    const context = await browser.newContext({
      ...devices['iPhone 13'],
      colorScheme: scheme,
      // The device descriptor implies webkit; force chromium-safe UA handling.
      isMobile: true,
      hasTouch: true,
    });

    await context.route(/tile\.openstreetmap\.org/, (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: TILE }),
    );

    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${scheme}] ${m.text()}`); });
    page.on('pageerror', (e) => consoleErrors.push(`[${scheme}] pageerror: ${e.message}`));

    // Count geolocation requests so we can prove a viewer is never prompted.
    let geoAsked = 0;
    await page.exposeFunction('__pfGeoAsked', () => { geoAsked++; });
    await page.addInitScript(() => {
      const wrap = (fn) => function (...args) {
        window.__pfGeoAsked?.();
        return fn.apply(navigator.geolocation, args);
      };
      const g = navigator.geolocation;
      if (g) {
        g.getCurrentPosition = wrap(g.getCurrentPosition);
        g.watchPosition = wrap(g.watchPosition);
      }
    });

    await page.goto(`http://localhost:${PORT}/index.html?demo=1`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);

    if (scheme === 'light') {
      // ── map tab ──
      check('boot spinner is gone', await page.locator('#boot').isHidden());
      check('app view visible', await page.locator('#view-app').isVisible());
      check('demo badge shown', await page.locator('.demo-flag').isVisible());

      const markerCount = await page.locator('.pf-marker').count();
      check('markers rendered for located people', markerCount === 3, `${markerCount} markers`);

      const staleCount = await page.locator('.pf-marker.stale').count();
      check('stale person greyed out', staleCount === 1, `${staleCount} stale`);

      const pill = await page.locator('#live-text').textContent();
      check('live pill counts correctly', pill.trim() === '2 of 3 live', `got "${pill.trim()}"`);

      const chips = await page.locator('.chip').count();
      check('person chips in sheet', chips === 3, `${chips} chips`);

      await page.screenshot({ path: `${SHOTS}/01-map-light.png` });

      // ── select a person ──
      await page.locator('.chip').first().click();
      await page.waitForTimeout(800);
      const sheetName = await page.locator('#sheet-body .row-name').textContent();
      check('tapping a chip selects that person', sheetName.trim() === 'Mum', `got "${sheetName.trim()}"`);
      await page.screenshot({ path: `${SHOTS}/02-map-selected.png` });

      // ── people tab ──
      await page.locator('.tabbtn[data-goto="people"]').click();
      await page.waitForTimeout(400);
      check('badge shows pending request', await page.locator('#tab-badge').isVisible());
      const badge = await page.locator('#tab-badge').textContent();
      check('badge count is 1', badge.trim() === '1', `got "${badge.trim()}"`);
      check('incoming request card shown',
        (await page.locator('[data-respond]').count()) === 2, 'allow + decline buttons');
      const pendingRow = await page.locator('.row', { hasText: 'Sam Ortiz' }).textContent();
      check('outgoing request labelled', pendingRow.includes('Waiting for them to allow it'));
      await page.screenshot({ path: `${SHOTS}/03-people.png`, fullPage: true });

      // ── settings tab ──
      await page.locator('.tabbtn[data-goto="settings"]').click();
      await page.waitForTimeout(400);
      const code = await page.locator('.code').textContent();
      check('finder ID formatted', code.trim() === 'K7M-2QP4', `got "${code.trim()}"`);
      check('browser-background caveat is surfaced',
        (await page.locator('.banner-warning').textContent()).includes("can't share in the background"));

      // A viewer-only user must never be nudged into broadcasting.
      const toggleState = await page.locator('#toggle-sharing').getAttribute('aria-checked');
      check('sharing defaults OFF in the browser', toggleState === 'false', `aria-checked=${toggleState}`);
      const shareStatus = await page.locator('#sharing-status').textContent();
      check('status says viewing only', shareStatus.includes('only viewing'), `got "${shareStatus.trim()}"`);
      check('no geolocation was requested on load', geoAsked === 0, `${geoAsked} calls`);

      await page.screenshot({ path: `${SHOTS}/04-settings.png`, fullPage: true });

      // Turning it on is a deliberate act, and it sticks across a reload.
      await page.locator('#toggle-sharing').click();
      await page.waitForTimeout(300);
      const onState = await page.locator('#toggle-sharing').getAttribute('aria-checked');
      check('toggle turns on when tapped', onState === 'true', `aria-checked=${onState}`);

      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      await page.locator('.tabbtn[data-goto="settings"]').click();
      await page.waitForTimeout(300);
      const persisted = await page.locator('#toggle-sharing').getAttribute('aria-checked');
      check('sharing choice persists across reload', persisted === 'true', `aria-checked=${persisted}`);

      // ...and back off again, leaving a clean slate for the later assertions.
      await page.locator('#toggle-sharing').click();
      await page.waitForTimeout(300);
      const offAgain = await page.locator('#toggle-sharing').getAttribute('aria-checked');
      check('toggle turns back off', offAgain === 'false', `aria-checked=${offAgain}`);

      // ── add-person modal + code normalisation ──
      await page.locator('.tabbtn[data-goto="people"]').click();
      await page.locator('#btn-add-people').click();
      await page.waitForTimeout(300);
      check('add modal opens', await page.locator('#modal-add').isVisible());

      const send = page.locator('#btn-send-request');
      check('send disabled while code incomplete', await send.isDisabled());

      // lowercase, with the letters people substitute for 0 and 1
      await page.locator('#input-code').fill('oil-23a');
      await page.waitForTimeout(200);
      const normalised = await page.locator('#input-code').inputValue();
      check('code normalised to alphabet', normalised === '01123A', `got "${normalised}"`);

      await page.locator('#input-code').fill('a4t9xb2');
      await page.waitForTimeout(200);
      check('send enabled at 7 chars', await send.isEnabled());
      const upper = await page.locator('#input-code').inputValue();
      check('code uppercased', upper === 'A4T9XB2', `got "${upper}"`);
      await page.screenshot({ path: `${SHOTS}/05-add.png` });

      await send.click();
      await page.waitForTimeout(300);
      check('confirmation step shown', await page.locator('#add-step-done').isVisible());
      await page.locator('#btn-done').click();
      check('modal closes', await page.locator('#modal-add').isHidden());
    } else {
      await page.screenshot({ path: `${SHOTS}/06-map-dark.png` });
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      check('dark theme applied', bg === 'rgb(11, 18, 32)', `body bg ${bg}`);
      await page.locator('.tabbtn[data-goto="settings"]').click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/07-settings-dark.png`, fullPage: true });
    }

    await context.close();
  }

  // ── unconfigured build should explain itself rather than white-screen ──
  const ctx = await browser.newContext({ ...devices['iPhone 13'], isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(`[plain] pageerror: ${e.message}`));

  // Serve placeholder config rather than whatever the repo's copy holds — once
  // someone fills in their real keys, the committed file is configured and this
  // case could never fire.
  await ctx.route('**/config.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body:
        "window.PF_CONFIG = { SUPABASE_URL: 'https://your-project-ref.supabase.co', " +
        "SUPABASE_ANON_KEY: 'your-anon-key' };",
    }),
  );

  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const notice = await page.locator('#auth-error').textContent();
  check('unconfigured build shows setup notice', notice.includes('Not connected yet'));
  check('sign-in form hidden when unconfigured', await page.locator('#auth-form').isHidden());
  await page.screenshot({ path: `${SHOTS}/08-unconfigured.png` });
  await ctx.close();

  await browser.close();
  server.close();

  console.log('\n--- console errors ---');
  console.log(consoleErrors.length ? consoleErrors.join('\n') : '(none)');
  console.log(`\n${failures.length ? 'FAILURES: ' + failures.join(', ') : 'ALL WEB CHECKS PASSED'}`);
  process.exit(failures.length || consoleErrors.length ? 1 : 0);
})();
