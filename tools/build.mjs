// MASS RUSH build pipeline — bundles TS, copies static files into dist/.
import { build } from 'esbuild';
import { cp, mkdir, rm, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const t0 = Date.now();
const res = await build({
  entryPoints: [path.join(root, 'src/main.ts')],
  bundle: true,
  outfile: path.join(dist, 'game.js'),
  format: 'iife',
  target: ['es2022'],
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  metafile: true,
});
const outKey = Object.keys(res.metafile.outputs).find((k) => k.endsWith('game.js'));
const bytes = res.metafile.outputs[outKey].bytes;

// static files
for (const f of ['index.html', 'style.css', 'manifest.webmanifest', 'sw.js']) {
  const src = path.join(root, 'src/static', f);
  if (existsSync(src)) await cp(src, path.join(dist, f));
}
const iconsDir = path.join(root, 'assets/icons');
if (existsSync(iconsDir)) {
  for (const f of await readdir(iconsDir)) {
    // skip the large source artwork; ship only the sized PWA icons
    if (f.endsWith('.png') && f !== 'icon-src.png') await cp(path.join(iconsDir, f), path.join(dist, f));
  }
}

async function dirSize(p) {
  let total = 0;
  for (const e of await readdir(p, { withFileTypes: true })) {
    const fp = path.join(p, e.name);
    total += e.isDirectory() ? await dirSize(fp) : (await stat(fp)).size;
  }
  return total;
}
const total = await dirSize(dist);
console.log(`build ok in ${Date.now() - t0}ms — game.js ${(bytes / 1024).toFixed(1)} KB, dist total ${(total / 1024 / 1024).toFixed(2)} MB`);
