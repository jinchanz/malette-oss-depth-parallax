import assert from 'node:assert/strict';
import { startDemoServer } from '../scripts/serve-demo.mjs';

const pwSpecifier = process.env.PLAYWRIGHT_MODULE || 'playwright';
const { chromium } = await import(pwSpecifier);

const { server, port } = await startDemoServer(0);
const baseUrl = `http://127.0.0.1:${port}/demo/`;

let browser = null;
try {
  const launchOpts = {
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  };
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  } else if (process.env.PLAYWRIGHT_CHANNEL) {
    launchOpts.channel = process.env.PLAYWRIGHT_CHANNEL;
  }
  browser = await chromium.launch(launchOpts);

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);

  const consoleErrors = [];
  const externalRequests = [];
  page.on('pageerror', err => consoleErrors.push(String(err)));
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('request', req => {
    const u = req.url();
    if (!u.startsWith('http://127.0.0.1:') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      externalRequests.push(u);
    }
  });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });

  await page.waitForFunction(() => {
    const el = document.querySelector('#viewer');
    const st = el?.getState?.();
    return Boolean(st && st.hasImage && (st.renderer === 'webgl' || st.renderer === '2d'));
  }, null, { timeout: 12000 });

  const initialState = await page.evaluate(() => {
    const el = document.querySelector('#viewer');
    const canvas = el.shadowRoot.querySelector('canvas');
    return {
      defined: Boolean(customElements.get('depth-parallax-photo')),
      state: el.getState(),
      width: canvas.width,
      height: canvas.height,
      snapshot: canvas.toDataURL('image/png'),
      overflowX: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  assert.equal(initialState.defined, true);
  assert.equal(initialState.state.hasImage, true);
  assert.equal(initialState.state.hasDepth, true);
  assert.ok(initialState.width > 0 && initialState.height > 0);
  assert.ok(initialState.snapshot.length > 1000, 'Rendered canvas snapshot must not be blank');
  assert.equal(initialState.overflowX, false, 'Desktop 1440px must not overflow horizontally');

  // Switch scene & motion mode
  await page.click('button[data-sample="alpine"]');
  await page.click('button[data-motion="still"]');
  await page.waitForTimeout(150);

  // Move pointer via keyboard & verify pixel change
  await page.locator('#viewer').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);

  const afterKey = await page.evaluate(() => {
    const el = document.querySelector('#viewer');
    const canvas = el.shadowRoot.querySelector('canvas');
    return {
      state: el.getState(),
      snapshot: canvas.toDataURL('image/png'),
      snippet: document.querySelector('#snippet').textContent,
    };
  });
  assert.equal(afterKey.state.motion, 'still');
  assert.ok(afterKey.state.pointerX > 0.1, `Expected pointerX > 0.1, got ${afterKey.state.pointerX}`);
  assert.notEqual(afterKey.snapshot, initialState.snapshot);
  assert.match(afterKey.snippet, /motion="still"/);

  // Depth inspector toggle
  await page.click('#toggle-depth');
  const inspectorVisible = await page.evaluate(() => !document.querySelector('#depth-inspector').hidden);
  assert.equal(inspectorVisible, true);

  // Reset pose and wait for exponential damping to settle near 0
  await page.click('#reset-pose');
  await page.waitForFunction(() => {
    const st = document.querySelector('#viewer')?.getState?.();
    return Boolean(st && Math.abs(st.pointerX) < 0.02 && Math.abs(st.pointerY) < 0.02);
  }, null, { timeout: 4000 });

  // Verify DOM detach + re-attach retains textures and renders non-blank canvas
  await page.evaluate(() => {
    const el = document.querySelector('#viewer');
    const parent = el.parentElement;
    el.remove();
    parent.append(el);
  });
  await page.waitForTimeout(150);
  const afterReattach = await page.evaluate(() => {
    const el = document.querySelector('#viewer');
    const canvas = el.shadowRoot.querySelector('canvas');
    return {
      state: el.getState(),
      snapshotLen: canvas.toDataURL('image/png').length,
    };
  });
  assert.equal(afterReattach.state.hasImage, true);
  assert.ok(afterReattach.snapshotLen > 1000, 'Re-attached element must render non-blank canvas');

  // Verify dome fallback when depth-src is removed
  await page.evaluate(() => {
    const el = document.querySelector('#viewer');
    el.removeAttribute('depth-src');
  });
  await page.waitForFunction(() => {
    const st = document.querySelector('#viewer')?.getState?.();
    return Boolean(st && st.hasImage && st.hasDepth === false);
  }, null, { timeout: 5000 });

  // Verify prefers-reduced-motion: reduce updates component state
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => {
    const st = document.querySelector('#viewer')?.getState?.();
    return Boolean(st && st.reducedMotion === true);
  }, null, { timeout: 4000 });

  // Mobile 390px responsiveness check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth, null, {
    timeout: 4000,
  });

  assert.deepEqual(consoleErrors, [], `Unexpected console/page errors: ${consoleErrors.join('; ')}`);
  assert.deepEqual(externalRequests, [], `Demo made external network requests: ${externalRequests.join(', ')}`);

  console.log(
    `Playwright demo check PASS (renderer=${initialState.state.renderer}, desktop=1440px, mobile=390px, 0 external requests)`,
  );
} finally {
  await browser?.close().catch(() => {});
  await new Promise(resolve => server.close(resolve));
}
