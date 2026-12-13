// Records the four parts of the demo against the seeded emulators, each as a
// run of frames with named marks (screencast from the browser: sharper than
// Playwright's own video), then draws the title cards and captions as
// pictures. compose.py turns it all into the two videos.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { seed, PASSWORD } from './seed.mjs';
import { serve, openApp, tap, typeInto, PHONE, onTap } from './lib.mjs';
import { chromium } from 'playwright';

const out = process.argv[2] || 'demo-out';
await mkdir(`${out}/scenes`, { recursive: true });
await seed();
const server = await serve(process.argv[3] || '../../build/web');

/** Frames as they change, with the time each arrived; marks and taps on the same clock. */
async function capture(page, dir) {
  await mkdir(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  const marks = {};
  const taps = [];
  const t0 = Date.now();
  onTap.fn = (x, y) => taps.push({ t: (Date.now() - t0) / 1000, x: Math.round(x), y: Math.round(y) });
  cdp.on('Page.screencastFrame', async (f) => {
    const name = `f${String(frames.length + 1).padStart(5, '0')}.jpg`;
    frames.push({ file: name, t: (Date.now() - t0) / 1000 });
    writeFile(`${dir}/${name}`, Buffer.from(f.data, 'base64'));
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: PHONE.width * 2, maxHeight: PHONE.height * 2, everyNthFrame: 1 });
  return {
    mark: (n) => { marks[n] = (Date.now() - t0) / 1000; console.log(`  mark ${n} @ ${marks[n].toFixed(1)}s`); },
    stop: async () => {
      marks.end = (Date.now() - t0) / 1000;
      await cdp.send('Page.stopScreencast').catch(() => {});
      await new Promise((r) => setTimeout(r, 500));
      await writeFile(`${dir}/frames.json`, JSON.stringify({ frames, marks, taps, viewport: PHONE }, null, 1));
    },
  };
}

const pause = (page, s) => page.waitForTimeout(s * 1000);

async function scene(name, email, steps) {
  console.log('scene', name);
  const { browser, page, logs } = await openApp();
  const cap = await capture(page, `${out}/scenes/${name}`);
  try {
    cap.mark('login');
    await pause(page, 1);
    await typeInto(page, /ইমেইল/, email, { delay: 60 });
    await typeInto(page, /পাসওয়ার্ড/, PASSWORD, { delay: 60 });
    await pause(page, 0.5);
    await tap(page, /^লগইন$/, { role: 'button' });
    await pause(page, 3.5);
    cap.mark('home');
    await steps(page, cap.mark);
    await pause(page, 2);
  } catch (e) {
    console.log(name, 'FAILED:', e.message);
    await page.screenshot({ path: `${out}/failed-${name}.png` });
    throw e;
  } finally {
    await cap.stop();
    await writeFile(`${out}/console-${name}.txt`, logs.join('\n'));
    await browser.close();
  }
}

const scroll = async (page, dy, times = 1) => {
  for (let i = 0; i < times; i++) {
    await page.mouse.move(206, 520);
    await page.mouse.wheel(0, dy);
    await pause(page, 1.2);
  }
};

try {
  await scene('newcomer', 'tania@demo.kistify', async (page, mark) => {
    await pause(page, 1.5);
    await tap(page, /নতুন গ্রুপ/);
    await pause(page, 2);
    await typeInto(page, /গ্রুপের নাম/, 'মিরপুর ফ্ল্যাট প্রকল্প', { delay: 80 });
    await typeInto(page, /জমির লোকেশন/, 'মিরপুর ১২, ঢাকা', { delay: 80 });
    await typeInto(page, /মোট জমির মূল্য/, '4500000', { delay: 90 });
    await typeInto(page, /মোট কিস্তি সংখ্যা/, '36', { delay: 120 });
    await typeInto(page, /প্রতি মাসে বিল্ডারকে/, '125000', { delay: 90 });
    await pause(page, 1);
    mark('filled');
    await scroll(page, 500, 2);
    await tap(page, /^তৈরি করুন$/, { role: 'button' });
    await pause(page, 4);
  });

  await scene('creator', 'rahim@demo.kistify', async (page, mark) => {
    await pause(page, 2);
    await tap(page, /পূর্বাচল/);
    await pause(page, 2.5);
    mark('dashboard');
    await pause(page, 1.5);
    await scroll(page, 280, 3);
    await pause(page, 1);
    await scroll(page, -840, 1);
    await tap(page, /^সদস্যরা$/, { role: 'tab' });
    await pause(page, 1);
    mark('members');
    await pause(page, 4);
  });

  await scene('member', 'nasrin@demo.kistify', async (page, mark) => {
    await tap(page, /পূর্বাচল/);
    await pause(page, 2);
    await tap(page, /কিস্তি এন্ট্রি/, { role: 'tab' });
    await pause(page, 1.5);
    mark('entries');
    await pause(page, 1.5);
    await tap(page, /পেমেন্ট এন্ট্রি দিন/);
    await pause(page, 1);
    mark('form');
    await pause(page, 3);
    await tap(page, /^জমা দিন$/, { role: 'button' });
    await pause(page, 3);
    mark('submitted');
  });

  await scene('collector', 'salma@demo.kistify', async (page, mark) => {
    await tap(page, /পূর্বাচল/);
    await pause(page, 2);
    await tap(page, /কিস্তি এন্ট্রি/, { role: 'tab' });
    await pause(page, 1);
    await tap(page, /অনুমোদনের অপেক্ষায়/);
    await pause(page, 1.5);
    mark('pending');
    await pause(page, 2);
    await tap(page, /^অনুমোদন করুন$/, { role: 'button' });
    await pause(page, 2);
    await tap(page, /^অনুমোদন করুন$/, { role: 'button' });
    await pause(page, 2.5);
    mark('approved');
    await tap(page, /ড্যাশবোর্ড/, { role: 'tab' });
    await pause(page, 1.5);
    mark('dashfull');
    await pause(page, 3);
    await tap(page, /বিল্ডার পেমেন্ট/, { role: 'tab' });
    await pause(page, 1.5);
    mark('builder');
    await tap(page, /বিল্ডারকে জমার এন্ট্রি দিন/);
    await pause(page, 1.5);
    await typeInto(page, /পরিমাণ/, '100000', { delay: 110 });
    await typeInto(page, /রেফারেন্স/, 'BRAC-20261210', { delay: 70 });
    await pause(page, 1);
    await tap(page, /^সংরক্ষণ করুন$/, { role: 'button' });
    await pause(page, 3);
    await tap(page, /সবার হিসাব/, { role: 'tab' });
    await pause(page, 1.5);
    mark('transparency');
    await pause(page, 3);
    await scroll(page, 300, 2);
    await pause(page, 1.5);
  });

  // Reports and the activity log are for the creator and admins only; the
  // admin looks after the collector's work, so the log shows it.
  await scene('admin', 'karim@demo.kistify', async (page, mark) => {
    await tap(page, /পূর্বাচল/);
    await pause(page, 2);
    await tap(page, /^রিপোর্ট$/, { role: 'tab' });
    await pause(page, 1.5);
    mark('reports');
    await pause(page, 2);
    await scroll(page, 300, 1);
    await pause(page, 1.5);
    await tap(page, /অ্যাক্টিভিটি লগ/, { role: 'tab' });
    await pause(page, 1.5);
    mark('log');
    await pause(page, 2);
    await scroll(page, 300, 2);
    await pause(page, 1);
  });

  await scene('savings', 'karim@demo.kistify', async (page, mark) => {
    await tap(page, /অফিস বন্ধুদের সঞ্চয়/);
    await pause(page, 2.5);
    mark('dashboard');
    await pause(page, 3);
    await scroll(page, 250, 2);
    await pause(page, 2.5);
    mark('dashend');
    await tap(page, /ব্যাংকে জমা/, { role: 'tab' });
    await pause(page, 1.5);
    mark('deposits');
    await pause(page, 4);
  });

  await scene('lottery', 'salma@demo.kistify', async (page, mark) => {
    await tap(page, /শান্তিনগর মহল্লা সমিতি/);
    await pause(page, 2.5);
    mark('dashboard');
    await pause(page, 2);
    await tap(page, /^লটারি$/, { role: 'tab' });
    await pause(page, 1.5);
    mark('lottery');
    await pause(page, 3);
    await scroll(page, 300, 1);
    await pause(page, 1.5);
    await scroll(page, -300, 1);
    await tap(page, /^লটারি করুন$/);
    await pause(page, 1.5);
    mark('dialog');
    await pause(page, 2);
    await tap(page, /^লটারি করুন$/, { last: true });
    await pause(page, 3);
    mark('drawn');
    await pause(page, 3);
  });
} finally {
  server.close();
}

// Title cards and captions, drawn by the browser (it shapes Bangla right).
const timeline = JSON.parse(await readFile('timeline.json', 'utf8'));
const icon = (await readFile('../../store/icon-512.png')).toString('base64');
const font = (await readFile('../../assets/fonts/NotoSansBengali-Bold.ttf')).toString('base64');
const fontR = (await readFile('../../assets/fonts/NotoSansBengali-Regular.ttf')).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/ttf;base64,${font});font-weight:700}
@font-face{font-family:B;src:url(data:font/ttf;base64,${fontR});font-weight:400}
*{margin:0;box-sizing:border-box}body{width:1920px;height:1080px;font-family:B,sans-serif;overflow:hidden}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await mkdir(`${out}/art`, { recursive: true });
const shot = async (html, file, transparent = false) => {
  await page.setContent(`<style>${css}</style>${html}`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/art/${file}`, omitBackground: transparent });
};
// The stage behind the phone: brand gradient, with a hole where the screen goes.
const SCREEN = { x: 250, y: 70, w: 434, h: 940, r: 46 };
await shot(`<div style="position:absolute;inset:0;background:linear-gradient(135deg,#0f6e5a,#26a69a 60%,#e0b252)"></div>
  <div style="position:absolute;left:${SCREEN.x - 16}px;top:${SCREEN.y - 16}px;width:${SCREEN.w + 32}px;height:${SCREEN.h + 32}px;border-radius:${SCREEN.r + 16}px;background:#11151a;box-shadow:0 30px 80px rgba(0,0,0,.35)"></div>
  <div style="position:absolute;left:${SCREEN.x}px;top:${SCREEN.y}px;width:${SCREEN.w}px;height:${SCREEN.h}px;border-radius:${SCREEN.r}px;background:#000;box-shadow:0 0 0 2000px transparent"></div>
  <div style="position:absolute;left:820px;top:90px;display:flex;align-items:center;gap:22px"><img src="data:image/png;base64,${icon}" style="width:84px;height:84px;border-radius:20px">
   <div style="color:#fff"><div style="font-size:54px;font-weight:700;line-height:1">Kistify</div><div style="font-size:28px;opacity:.9">কিস্তি রাখুন গুছিয়ে</div></div></div>`, 'stage.png');
await writeFile(`${out}/art/screen.json`, JSON.stringify(SCREEN));
// Captions: the step's line, big, beside the phone.
for (const kind of ['tutorial', 'promo']) {
  for (const [i, s] of timeline[kind].entries()) {
    if (s.card) continue;
    const step = kind === 'tutorial' ? `<div style="font-size:30px;color:#ffe9b0;font-weight:700;margin-bottom:14px">ধাপ ${String(timeline[kind].slice(0, i + 1).filter((x) => !x.card).length).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d])}</div>` : '';
    await shot(`<div style="position:absolute;left:820px;top:380px;width:1000px;color:#fff">${step}<div style="font-size:66px;font-weight:700;line-height:1.25;text-shadow:0 4px 18px rgba(0,0,0,.25)">${s.cap}</div></div>`, `cap-${kind}-${i}.png`, true);
  }
}
// Whose phone it is, a chip above the tutorial's captions.
for (const [name, text] of Object.entries(timeline.badges)) {
  await shot(`<div style="position:absolute;left:820px;top:286px;display:flex;align-items:center;gap:14px;padding:12px 26px 12px 16px;border-radius:40px;background:rgba(255,255,255,.16);border:2px solid rgba(255,255,255,.35);color:#fff;font-size:30px;font-weight:700">
    <span style="display:inline-block;width:20px;height:20px;border-radius:50%;background:#ffd36b;box-shadow:0 0 0 6px rgba(255,211,107,.3)"></span>${text}</div>`, `badge-${name}.png`, true);
}
// Title and closing cards.
for (const [name, line] of [['intro', 'বন্ধুরা মিলে কিস্তি, সমিতি, সঞ্চয়: সব হিসাব এক অ্যাপে'], ['outro', 'স্বচ্ছ হিসাব, নিশ্চিন্ত সম্পর্ক']]) {
  await shot(`<div style="position:absolute;inset:0;background:linear-gradient(135deg,#0f6e5a,#26a69a 60%,#e0b252);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-align:center">
    <img src="data:image/png;base64,${icon}" style="width:220px;height:220px;border-radius:52px;box-shadow:0 20px 60px rgba(0,0,0,.3)">
    <div style="font-size:120px;font-weight:700;margin-top:34px;line-height:1">Kistify</div>
    <div style="font-size:48px;margin-top:18px;font-weight:700">কিস্তি রাখুন গুছিয়ে</div>
    <div style="font-size:34px;margin-top:26px;opacity:.92">${line}</div></div>`, `card-${name}.png`);
}
await browser.close();
console.log('recorded and drew the art');
