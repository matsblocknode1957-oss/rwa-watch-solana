// Simple static server for dashboard testing.
// Serves dashboard/ files at / and mocks /api/data from sample-data.json.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT      = path.join(__dirname, '..', 'dashboard');
const SAMPLE    = path.join(__dirname, 'sample-data.json');

const MIME = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
};

export function createServer(port = 9876) {
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];

    if (url === '/api/data') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(fs.readFileSync(SAMPLE));
      return;
    }

    const filePath = url === '/' ? path.join(ROOT, 'index.html') : path.join(ROOT, url);
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }

    try {
      const data = fs.readFileSync(filePath);
      const ext  = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  return new Promise(resolve => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}
