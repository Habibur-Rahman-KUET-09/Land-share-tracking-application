// Shared by probe.mjs and record.mjs: serve the demo web build, open it at a
// phone's size, and find things by the labels Flutter's accessibility puts in
// the page.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.ttf': 'font/ttf', '.otf': 'font/otf', '.css': 'text/css', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };

export function serve(root, port = 5600) {
  return new Promise((ok) => {
    const s = createServer(async (req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      try {
        const body = await readFile(join(root, p));
        res.writeHead(200, { 'Content-Type': TYPES[extname(p)] || 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(await readFile(join(root, 'index.html')));
      }
    });
    s.listen(port, () => ok(s));
  });
}

export const PHONE = { width: 412, height: 892 };

export async function openApp({ video } = {}) {
  const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
  const context = await browser.newContext({
    viewport: PHONE, deviceScaleFactor: 2, locale: 'bn-BD', timezoneId: 'Asia/Dhaka', hasTouch: true,
    ...(video ? { recordVideo: { dir: video, size: { width: PHONE.width * 2, height: PHONE.height * 2 } } } : {}),
  });
  const page = await context.newPage();
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`${m.type()}: ${m.text()}`.slice(0, 400)); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e.message.slice(0, 400)));
  // The Auth emulator's own "emulator mode" banner is not part of the app.
  await page.addInitScript(() => {
    const css = '.firebase-emulator-warning{display:none!important}';
    const add = () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add);
  });
  await page.goto('http://localhost:5600/');
  await page.waitForSelector('flt-semantics', { timeout: 90000, state: 'attached' });
  await page.waitForTimeout(1500);
  return { browser, context, page, logs };
}

/** Every labelled thing on screen now: role, label/text, and where. */
export async function labels(page) {
  return page.evaluate(() => [...document.querySelectorAll('flt-semantics, flt-semantics input, flt-semantics textarea')]
    .map((e) => {
      const r = e.getBoundingClientRect();
      const label = (e.getAttribute('aria-label') || '').trim();
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ');
      return { tag: e.tagName.toLowerCase(), role: e.getAttribute('role') || '', label, text: own, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    })
    .filter((o) => (o.label || o.text || o.role || o.tag !== 'flt-semantics') && o.w > 0 && o.h > 0));
}

/** The centre of the first (or with `last`, the last) labelled thing whose label or text matches. */
export async function find(page, re, { role, last } = {}) {
  const all = await labels(page);
  const hit = all[last ? 'findLast' : 'find']((o) => (!role || o.role === role) && (re.test(o.label) || re.test(o.text)));
  return hit ? { x: hit.x + hit.w / 2, y: hit.y + hit.h / 2, hit } : null;
}

/** Set `onTap.fn` to hear of every tap (where, in page pixels). */
export const onTap = { fn: null };

export async function tap(page, re, opts = {}) {
  for (let i = 0; i < (opts.tries ?? 20); i++) {
    const f = await find(page, re, opts);
    if (f) {
      await page.mouse.move(f.x, f.y, { steps: 8 });
      onTap.fn?.(f.x, f.y);
      await page.mouse.click(f.x, f.y);
      return f.hit;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('not found on screen: ' + re);
}

/** Tap a text field (found by its label), then type into it like a person. */
export async function typeInto(page, re, text, { delay = 45 } = {}) {
  await tap(page, re);
  await page.waitForTimeout(400);
  await page.keyboard.type(text, { delay });
}
