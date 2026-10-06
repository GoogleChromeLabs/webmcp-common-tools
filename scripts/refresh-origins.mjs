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

// List high-traffic origins from a Tranco CSV that are not yet classified in
// research/top-origins.json. Read-only: it never rewrites the research file.
//
//   curl -sSfL -o /tmp/tranco.zip https://tranco-list.eu/top-1m.csv.zip && unzip -p /tmp/tranco.zip > /tmp/tranco.csv
//   npm run refresh:origins -- /tmp/tranco.csv --top 200
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT } from '../lib/load.mjs';

const { values, positionals } = parseArgs({ options: { top: { type: 'string', default: '200' } }, allowPositionals: true });
if (positionals.length !== 1) {
  console.error('usage: npm run refresh:origins -- <tranco.csv> [--top N]');
  process.exit(2);
}
const top = Math.max(1, Math.min(100000, Number(values.top) || 200));
const csvPath = path.resolve(positionals[0]);
if (!csvPath.endsWith('.csv')) {
  console.error('expected a .csv file');
  process.exit(2);
}

const research = JSON.parse(await readFile(path.join(ROOT, 'research/top-origins.json'), 'utf8'));
const classified = new Set(research.origins.map((o) => o.origin.replace(/^www\./, '')));

// Infra/CDN/ad/API origins that are never consumer destinations.
const INFRA = /(googleapis|gstatic|googleusercontent|doubleclick|googlesyndication|googletagmanager|google-analytics|akamai|akadns|cloudflare|cloudfront|amazonaws|azure|windows\.net|msftncsi|apple-dns|icloud-content|fbcdn|cdninstagram|tiktokcdn|edgekey|edgesuite|fastly|root-servers|digicert|sentry|app-measurement|crashlytics|appsflyer|adnxs|criteo|rubiconproject|pubmatic|casalemedia|scorecardresearch|demdex|omtrdc|bing\.net|trafficmanager|office\.net|live\.net|skype|gvt[12]|ytimg|ggpht|nflxso|nflxvideo|spotifycdn|scdn|jsdelivr|unpkg)/i;

const lines = (await readFile(csvPath, 'utf8')).split(/\r?\n/).slice(0, top);
const missing = [];
for (const line of lines) {
  const [rank, domain] = line.split(',');
  if (!domain || INFRA.test(domain)) continue;
  if (!classified.has(domain.trim().toLowerCase())) missing.push(`${rank.padStart(5)}  ${domain.trim()}`);
}
console.log(`${classified.size} origins classified; ${missing.length} unclassified non-infra origins in Tranco top ${top}:`);
console.log(missing.join('\n'));
