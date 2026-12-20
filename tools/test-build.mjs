// tools/test-build.mjs — bundle tests (and their src imports) to .test-build/ as ESM
import esbuild from 'esbuild';
import { readdir, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testsDir = path.join(root, 'tests');
const outDir = path.join(root, '.test-build');

const files = (await readdir(testsDir)).filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.mjs'));
if (files.length === 0) {
  console.error('no tests found in tests/');
  process.exit(1);
}
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

await esbuild.build({
  entryPoints: files.map((f) => path.join(testsDir, f)),
  outdir: outDir,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: 'inline',
  outExtension: { '.js': '.mjs' },
  logLevel: 'warning',
});
console.log(`bundled ${files.length} test file(s) -> .test-build/`);
