#!/usr/bin/env node
/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Minimal static server for the examples. Development only.
//
//   npm run serve              # http://127.0.0.1:8787/examples/commerce/
//   npm run serve -- --port 9000
//
// Security posture:
//   * binds to 127.0.0.1 only (never exposed on the network);
//   * GET/HEAD only;
//   * serves only allow-listed top-level directories of the repo;
//   * resolves every path and rejects anything outside the repo root
//     (path traversal, encoded "..", NUL bytes);
//   * strict CSP + nosniff + no framing on every response.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOST = '127.0.0.1';
const ALLOWED_DIRS = new Set(['examples', 'runtime', 'lib', 'dist']);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};
const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

function parsePort(argv) {
  const i = argv.indexOf('--port');
  if (i === -1) return 8787;
  const raw = argv[i + 1] ?? '';
  if (!/^\d{2,5}$/.test(raw) || Number(raw) < 1024 || Number(raw) > 65535) {
    console.error('--port must be an integer between 1024 and 65535');
    process.exit(2);
  }
  return Number(raw);
}

/** Map a URL pathname to an absolute file path inside ROOT, or null if not allowed. */
export function resolveSafe(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  if (decoded.endsWith('/')) decoded += 'index.html';
  const rel = path.normalize(decoded).replace(/^([/\\])+/, '');
  const top = rel.split(/[/\\]/)[0];
  if (!ALLOWED_DIRS.has(top)) return null;
  const abs = path.resolve(ROOT, rel);
  if (!abs.startsWith(ROOT + path.sep)) return null;
  if (!MIME[path.extname(abs)]) return null;
  return abs;
}

function send(res, status, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
  let url;
  try {
    url = new URL(req.url ?? '/', `http://${HOST}`);
  } catch {
    return send(res, 400, 'Bad Request');
  }
  if (url.pathname === '/') {
    res.writeHead(302, { ...SECURITY_HEADERS, Location: '/examples/commerce/' });
    return res.end();
  }
  const file = resolveSafe(url.pathname);
  if (!file) return send(res, 404, 'Not Found');
  try {
    const s = await stat(file);
    if (!s.isFile()) return send(res, 404, 'Not Found');
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[path.extname(file)], 'Content-Length': s.size });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch {
    send(res, 404, 'Not Found');
  }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = parsePort(process.argv.slice(2));
  server.listen(port, HOST, () => {
    console.log(`Serving examples at http://${HOST}:${port}/examples/commerce/ (Ctrl+C to stop)`);
  });
}
