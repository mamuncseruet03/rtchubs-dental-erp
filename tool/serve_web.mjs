// Serves the Flutter web build and forwards /api/* to the Dental ERP backend,
// so the app and the API share one origin (no CORS setup needed).
//
//   node tool/serve_web.mjs [port] [backend]
//   defaults: port 8080, backend http://localhost:3000
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const port = Number(process.argv[2] || process.env.PORT || 8080);
const backend = new URL(process.argv[3] || process.env.BACKEND || 'http://localhost:3000');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'web');

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.otf': 'font/otf',
  '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.frag': 'application/octet-stream',
};

function proxy(req, res) {
  const headers = { ...req.headers, host: backend.host };
  delete headers.origin; // the backend sees a same-origin server call
  const up = http.request(
    { hostname: backend.hostname, port: backend.port || 80, path: req.url, method: req.method, headers },
    (r) => {
      res.writeHead(r.statusCode || 502, r.headers);
      r.pipe(res);
    },
  );
  up.on('error', (e) => {
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: `Backend not reachable at ${backend.origin}: ${e.message}` }));
  });
  req.pipe(up);
}

function serveFile(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(root, urlPath);
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html'); // SPA routes
  const ext = path.extname(file);
  res.writeHead(200, {
    'content-type': types[ext] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
}

http
  .createServer((req, res) => (req.url.startsWith('/api/') ? proxy(req, res) : serveFile(req, res)))
  .listen(port, '0.0.0.0', () => {
    console.log(`Dental ERP app on http://localhost:${port} (API -> ${backend.origin})`);
  });
