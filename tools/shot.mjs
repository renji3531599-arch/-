// tools/shot.mjs — headless smoke test + screenshots (chromium via @sparticuz/chromium)
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'tmp-shots');
await mkdir(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const data = await readFile(path.join(dist, p));
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('nf');
  }
});
await new Promise((r) => server.listen(8123, '127.0.0.1', r));

const logs = [];
const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  headless: true,
  args: [
    ...chromium.args,
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox',
  ],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[PAGEERROR] ${e.message}`));

const shot = async (name) => {
  await page.screenshot({ path: path.join(outDir, name) });
  console.log('shot:', name);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clickVisible = async (sel) =>
  page.evaluate((s) => {
    const els = [...document.querySelectorAll(s)];
    const el = els.find((e) => {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      if (r.width < 4 || r.height < 4) return false;
      if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
      const host = e.closest('.screen.on, .sheet.on, .reward.on, #hud');
      return !!host && cs.pointerEvents !== 'none';
    });
    if (!el) return false;
    el.click();
    return true;
  }, sel);

const proj = () =>
  page.evaluate(() => {
    const d = window.__MR;
    if (!d) return null;
    const v = d.swarm.group.position.clone().project(d.stage.camera);
    return {
      swarmScreen: [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight)],
      cam: d.stage.camera.position.toArray().map((n) => +n.toFixed(2)),
      px: +d.px.toFixed(2),
      target: +d.target.toFixed(2),
      phase: d.phase,
      missingSfx: d.audio.missing.length,
    };
  });

const mr = () => page.evaluate(() => {
  const d = window.__MR;
  if (!d) return null;
  return { phase: d.phase, px: +d.px.toFixed(2), pz: +d.pz.toFixed(2), target: +d.target.toFixed(2), power: Math.round(d.power), stage: d.stageNo, paused: d.paused };
});

try {
  await page.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(6000);
  await shot('01-title.png');

  await page.mouse.click(195, 400);
  await sleep(1800);
  await shot('02-hub.png');

  // DOM introspection: nav labels + shop icons
  const dom = await page.evaluate(() => {
    const nav = document.querySelector('#s-hub .navbtn');
    const span = nav?.querySelector('span');
    const r = {};
    if (nav) {
      r.navText = nav.innerText;
      r.navHTML = nav.innerHTML.slice(0, 160);
      r.navRect = JSON.stringify(nav.getBoundingClientRect());
      r.spanColor = span ? getComputedStyle(span).color : null;
      r.spanFont = span ? getComputedStyle(span).fontFamily : null;
      r.spanRect = span ? JSON.stringify(span.getBoundingClientRect()) : null;
    }
    return r;
  });
  console.log('DOM navbtn:', JSON.stringify(dom, null, 1));

  const shopOk = await clickVisible('[data-act="shop"]');
  if (shopOk) {
    await sleep(900);
    await shot('03-shop.png');
    const uicon = await page.evaluate(() => {
      const svg = document.querySelector('.ucard .uicon svg');
      if (!svg) return 'no svg';
      const cs = getComputedStyle(svg);
      const r = svg.getBoundingClientRect();
      return { w: r.width, h: r.height, stroke: cs.stroke, fill: cs.fill, display: cs.display };
    });
    console.log('uicon svg:', JSON.stringify(uicon));
    await page.mouse.click(195, 40); // scrim close
    await sleep(600);
  }

  // prestige / achievements sheets from the hub
  for (const [act, name] of [['prestige', '03c-prestige'], ['achv', '03d-achv']]) {
    const ok = await clickVisible(`[data-act="${act}"]`);
    if (ok) {
      await sleep(800);
      await shot(`${name}.png`);
      await page.mouse.click(195, 40); // scrim close
      await sleep(500);
    } else {
      console.log('sheet not opened:', act);
    }
  }

  // settings sheet
  const setOk = await clickVisible('[data-act="settings"]');
  if (setOk) {
    await sleep(800);
    await shot('03b-settings.png');
    const cred = await clickVisible('[data-act="credits"]');
    if (cred) { await sleep(700); await shot('03e-credits.png'); await page.mouse.click(195, 40); await sleep(400); }
    await page.mouse.click(195, 40);
    await sleep(500);
  }

  await clickVisible('[data-act="start"]');
  await sleep(2600);
  await shot('04-run-intro.png');
  console.log('state:', JSON.stringify(await mr()));
  await sleep(5000);
  await shot('05-run-mid.png');
  console.log('state:', JSON.stringify(await mr()));

  // steer right
  await page.mouse.move(100, 500);
  await page.mouse.down();
  await page.mouse.move(320, 500, { steps: 14 });
  await page.mouse.up();
  await sleep(900);
  await shot('06-run-steer.png');
  console.log('state after steer:', JSON.stringify(await mr()));

  // ---- mid-run part isolation ----
  const hideR = (name) =>
    page.evaluate((n) => { const p = window.__MR.swarm.parts; for (const [k, o] of Object.entries(p)) o.visible = k !== n; }, name);
  const showAllR = () => page.evaluate(() => { for (const o of Object.values(window.__MR.swarm.parts)) o.visible = true; });
  await shot('r1-base.png');
  await hideR('glow'); await sleep(250); await shot('r2-noglow.png');
  await showAllR(); await hideR('tail'); await sleep(250); await shot('r3-notail.png');
  await showAllR();
  console.log('midrun proj:', JSON.stringify(await proj()));
  // ---- scene query: what objects live near the mystery ball (world x≈-2, z≈pz)? ----
  const near = await page.evaluate(() => {
    const d = window.__MR;
    const v = new (d.swarm.group.position.constructor)();
    const out = [];
    d.stage.scene.traverse((o) => {
      if (!o.isMesh && !o.isSprite && !o.isPoints) return;
      if (!o.visible) return;
      o.getWorldPosition(v);
      const pz = d.pz;
      const nearBall = Math.abs(v.x - -2) < 4 && Math.abs(v.z - pz - 2) < 8;
      const nearSwarm = Math.abs(v.x - d.px) < 3 && Math.abs(v.z - pz) < 4;
      if (nearBall || nearSwarm) {
        out.push({
          t: o.type + (o.geometry ? ':' + o.geometry.type : ''),
          near: nearBall ? 'BALL' : 'swarm',
          pos: [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)],
          col: o.material && o.material.color ? '#' + o.material.color.getHexString() : '',
        });
      }
    });
    return out.slice(0, 40);
  });
  console.log('NEAR OBJECTS:', JSON.stringify(near, null, 0));

  // poll until run completes (results screen)
  let done = false;
  for (let i = 0; i < 45; i++) {
    await sleep(2000);
    const s = await mr();
    if (s && (s.phase === 'done')) { done = true; console.log('run done at poll', i, JSON.stringify(s)); break; }
    if (i % 5 === 0) console.log('poll', i, JSON.stringify(s));
  }
  await sleep(1500);
  await shot('07-result.png');

  // retry / next — click whichever action screen is actually visible
  console.log('proj at result:', JSON.stringify(await proj()));
  const acted =
    (await clickVisible('[data-act="next"]')) ||
    (await clickVisible('[data-act="retry"]'));
  console.log('acted:', acted);
  if (acted) {
    await sleep(3000);
    await shot('08-retry.png');
    console.log('after action:', JSON.stringify(await mr()), JSON.stringify(await proj()));
    // ---- swarm part decomposition probe ----
    const parts = await page.evaluate(() => {
      const d = window.__MR;
      const cam = d.stage.camera;
      const V = d.swarm.group.position.constructor;
      const w = new V();
      const out = { children: d.swarm.group.children.map((c, i) => i + ':' + c.type), proj: {} };
      const add = (name, obj) => {
        obj.getWorldPosition(w);
        const v = w.clone().project(cam);
        out.proj[name] = [Math.round((v.x * 0.5 + 0.5) * innerWidth), Math.round((-v.y * 0.5 + 0.5) * innerHeight), +v.z.toFixed(3)];
      };
      add('group', d.swarm.group);
      for (const k of Object.keys(d.swarm.parts)) add(k, d.swarm.parts[k]);
      out.groupPos = d.swarm.group.position.toArray().map((n) => +n.toFixed(2));
      out.camPos = cam.position.toArray().map((n) => +n.toFixed(2));
      out.fov = cam.fov;
      out.roll = +cam.rotation.z.toFixed(3);
      return out;
    });
    console.log('SWARM PROBE:', JSON.stringify(parts));
    const hide = (name) =>
      page.evaluate((n) => { const p = window.__MR.swarm.parts; for (const [k, o] of Object.entries(p)) o.visible = k !== n; }, name);
    const showAll = () => page.evaluate(() => { for (const o of Object.values(window.__MR.swarm.parts)) o.visible = true; });
    await shot('p1-base.png');
    await hide('glow'); await sleep(250); await shot('p2-noglow.png');
    await showAll(); await hide('tail'); await sleep(250); await shot('p3-notail.png');
    await showAll(); await hide('core'); await sleep(250); await shot('p4-nocore.png');
    await showAll();

    const pause = await clickVisible('#h-pause');
    if (pause) { await sleep(900); await shot('09-pause.png'); }
    const resume = await clickVisible('[data-act="resume"]');
    if (resume) { await sleep(1500); console.log('resumed:', JSON.stringify(await mr())); }
    // steer left this time & screenshot
    await page.mouse.move(320, 500);
    await page.mouse.down();
    await page.mouse.move(60, 500, { steps: 14 });
    await page.mouse.up();
    await sleep(1200);
    await shot('10-steer-left.png');
    console.log('proj after left steer:', JSON.stringify(await proj()));
  }
  console.log('run completed:', done);
} catch (e) {
  logs.push('[HARNESS] ' + e.message);
}

const errs = logs.filter((l) => l.startsWith('[error]') || l.startsWith('[PAGEERROR]'));
console.log('--- errors:', errs.length, '---');
for (const l of errs.slice(0, 12)) console.log(l.slice(0, 500));
const warns = logs.filter((l) => l.startsWith('[warn]'));
const uniqWarn = [...new Set(warns.map((w) => w.slice(0, 90)))];
console.log('--- warns:', warns.length, '---');
for (const w of uniqWarn.slice(0, 8)) console.log(w);
await browser.close();
server.close();
