// First look at the demo build: signs in as the made-up group's creator and
// saves a screenshot and the list of labelled things on each main screen, so
// the recording script can be written against what is really there.
import { mkdir, writeFile } from 'node:fs/promises';
import { seed, PASSWORD } from './seed.mjs';
import { serve, openApp, labels, tap, find } from './lib.mjs';

const out = process.argv[2] || 'probe-out';
await mkdir(out, { recursive: true });
await seed();
const server = await serve(process.argv[3] || '../../build/web');
const { browser, page, logs } = await openApp();
let k = 0;
async function snap(name) {
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/${String(++k).padStart(2, '0')}-${name}.png` });
  await writeFile(`${out}/${String(k).padStart(2, '0')}-${name}.json`, JSON.stringify(await labels(page), null, 1));
}
try {
  await snap('login');
  const boxes = (await labels(page)).filter((o) => o.tag === 'input' || o.role === 'textbox');
  console.log('text fields:', JSON.stringify(boxes));
  const fields = await page.$$('input');
  if (fields.length >= 2) {
    await fields[0].fill('rahim@demo.kistify');
    await fields[1].fill(PASSWORD);
  }
  await snap('login-filled');
  await tap(page, /লগ ?ইন|login/i, { role: 'button' });
  await snap('home');
  await tap(page, /পূর্বাচল/);
  await snap('group');
  const tabs = (await labels(page)).filter((o) => o.role === 'tab');
  console.log('tabs:', JSON.stringify(tabs.map((t) => t.label || t.text)));
  for (const t of tabs) {
    const re = new RegExp((t.label || t.text).split('\n')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    await tap(page, re, { role: 'tab' });
    await snap('tab-' + (t.label || t.text).slice(0, 12).replace(/\W+/g, '_'));
  }
} catch (e) {
  console.log('probe stopped:', e.message);
  await snap('stopped');
} finally {
  await writeFile(`${out}/console.txt`, logs.join('\n'));
  await browser.close();
  server.close();
}
