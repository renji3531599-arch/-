// tools/probe-dom.mjs — quick DOM/CSS introspection against dist (no screenshots)
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const data = await readFile(path.join(dist, p));
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(8124, '127.0.0.1', r));

const browser = await puppeteer.launch({
  executablePath: await chromium.executablePath(),
  headless: true,
  args: [...chromium.args, '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox'],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await page.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
await sleep(5000);
await page.evaluate(() => { const b = document.querySelector('#s-title .tapzone') || document.body; b.click(); });
await sleep(1500);
await page.evaluate(() => document.querySelector('[data-act="shop"]')?.click());
await sleep(900);

const report = await page.evaluate(() => {
  const rect = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; };
  const card = document.querySelector('.ucard');
  const uicon = card?.querySelector('.uicon');
  const svg = uicon?.querySelector('svg');
  const pathEl = svg?.querySelector('path');
  const out = { found: { card: !!card, uicon: !!uicon, svg: !!svg, path: !!pathEl } };
  if (uicon) out.uiconRect = rect(uicon);
  if (svg) {
    const cs = getComputedStyle(svg);
    out.svgRect = rect(svg);
    out.svgStyle = { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, position: cs.position, stroke: cs.stroke, strokeWidth: cs.strokeWidth, overflow: cs.overflow, zIndex: cs.zIndex };
    out.svgAttrs = { viewBox: svg.getAttribute('viewBox'), width: svg.getAttribute('width'), height: svg.getAttribute('height'), class: svg.getAttribute('class') };
    out.svgHTML = svg.outerHTML.slice(0, 300);
  }
  if (pathEl) {
    const cs = getComputedStyle(pathEl);
    out.pathStyle = { stroke: cs.stroke, strokeWidth: cs.strokeWidth, fill: cs.fill, strokeDasharray: cs.strokeDasharray, opacity: cs.opacity, visibility: cs.visibility };
    out.pathLen = pathEl.getTotalLength?.();
    out.pathBBox = (() => { try { const b = pathEl.getBBox(); return [b.x, b.y, b.width, b.height].map((n) => +n.toFixed(1)); } catch (e) { return String(e); } })();
  }
  if (uicon) {
    const cs = getComputedStyle(uicon);
    out.uiconStyle = { overflow: cs.overflow, position: cs.position, display: cs.display, zIndex: cs.zIndex };
  }
  // also check hub nav icons + a few key elements
  const nav = document.querySelector('#s-hub .navbtn');
  if (nav) { const s = nav.querySelector('svg'); out.navSvg = s ? { rect: rect(s), stroke: getComputedStyle(s).stroke, sw: getComputedStyle(s).strokeWidth } : 'none'; }
  return out;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
server.close();
