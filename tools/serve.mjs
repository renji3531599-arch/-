// tools/serve.mjs — minimal static server for dist/ (npm run preview)
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const PORT = Number(process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

http
  .createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/') p = '/index.html';
      const fp = path.join(dist, p);
      if (!fp.startsWith(dist)) throw new Error('outside dist');
      const st = await stat(fp);
      const target = st.isDirectory() ? path.join(fp, 'index.html') : fp;
      const data = await readFile(target);
      res.writeHead(200, {
        'content-type': MIME[path.extname(target)] ?? 'application/octet-stream',
        'cache-control': 'no-cache',
      });
      res.end(data);
    } catch {
      const data = await readFile(path.join(dist, 'index.html')).catch(() => 'not found');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(data);
    }
  })
  .listen(PORT, '0.0.0.0', () => console.log(`MASS RUSH preview → http://0.0.0.0:${PORT}/`));
