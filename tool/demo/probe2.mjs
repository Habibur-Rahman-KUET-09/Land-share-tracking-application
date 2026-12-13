// Second look: the forms the video walks through, as each person would see
// them (a member paying, a collector approving and paying the builder, the
// creator making a group and opening the account page).
import { mkdir, writeFile } from 'node:fs/promises';
import { seed, PASSWORD } from './seed.mjs';
import { serve, openApp, labels, tap, typeInto } from './lib.mjs';

const out = process.argv[2] || 'probe-out';
await mkdir(out, { recursive: true });
await seed();
const server = await serve(process.argv[3] || '../../build/web');
let k = 0;

async function as(email, name, steps) {
  const { browser, page, logs } = await openApp();
  const snap = async (what) => {
    await page.waitForTimeout(1800);
    const f = `${out}/${String(++k).padStart(2, '0')}-${name}-${what}`;
    await page.screenshot({ path: f + '.png' });
    await writeFile(f + '.json', JSON.stringify(await labels(page), null, 1));
  };
  try {
    await typeInto(page, /ইমেইল/, email);
    await typeInto(page, /পাসওয়ার্ড/, PASSWORD);
    await tap(page, /^লগইন$/, { role: 'button' });
    await page.waitForTimeout(3000);
    await steps(page, snap);
  } catch (e) {
    console.log(name, 'stopped:', e.message);
    await snap('stopped');
  } finally {
    await writeFile(`${out}/console-${name}.txt`, logs.join('\n'));
    await browser.close();
  }
}

await as('nasrin@demo.kistify', 'member', async (page, snap) => {
  await tap(page, /পূর্বাচল/);
  await tap(page, /কিস্তি এন্ট্রি/, { role: 'tab' });
  await snap('entries');
  await tap(page, /পেমেন্ট এন্ট্রি দিন/);
  await snap('form');
});

await as('salma@demo.kistify', 'collector', async (page, snap) => {
  await tap(page, /পূর্বাচল/);
  await tap(page, /কিস্তি এন্ট্রি/, { role: 'tab' });
  await tap(page, /অনুমোদনের অপেক্ষায়/);
  await snap('pending');
  await tap(page, /বিল্ডার পেমেন্ট/, { role: 'tab' });
  await tap(page, /বিল্ডারকে জমার এন্ট্রি দিন/);
  await snap('builder-form');
});

await as('rahim@demo.kistify', 'creator', async (page, snap) => {
  await tap(page, /নতুন গ্রুপ/);
  await snap('create-group');
  await page.goBack().catch(() => {});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  await snap('after-back');
});
server.close();
