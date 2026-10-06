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

// Shared CLI helpers: argument parsing with allow-list validation and
// diagnostic printing.
import { parseArgs } from 'node:util';

/**
 * Parse CLI flags. `--domain` values are validated against the discovered
 * domain ids (never used to build paths unchecked).
 */
export function parseCli(options, knownDomains) {
  const { values } = parseArgs({ options, allowPositionals: false, strict: true });
  if (values.domain !== undefined) {
    const requested = String(values.domain).split(',').map((s) => s.trim()).filter(Boolean);
    const unknown = requested.filter((d) => !knownDomains.includes(d));
    if (unknown.length) {
      console.error(`Unknown domain(s): ${unknown.join(', ')}. Known: ${knownDomains.join(', ')}`);
      process.exit(2);
    }
    values.domains = requested;
  } else {
    values.domains = knownDomains;
  }
  return values;
}

const color = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
export const red = color(31);
export const yellow = color(33);
export const green = color(32);
export const dim = color(2);
export const bold = color(1);

export function printDiagnostics(diags, { quiet = false } = {}) {
  const errors = diags.filter((d) => d.level === 'error');
  const warnings = diags.filter((d) => d.level === 'warning');
  const byDomain = Map.groupBy(diags, (d) => d.domain ?? '(global)');
  for (const [domain, list] of byDomain) {
    if (quiet && !list.some((d) => d.level === 'error')) continue;
    console.log(bold(`\n${domain}`));
    for (const d of list) {
      if (quiet && d.level !== 'error') continue;
      const tag = d.level === 'error' ? red('error') : yellow('warn ');
      console.log(`  ${tag} ${dim(d.code.padEnd(24))} ${d.where}: ${d.message}`);
    }
  }
  console.log(`\n${errors.length ? red(`${errors.length} error(s)`) : green('0 errors')}, ${warnings.length} warning(s)`);
  return { errors: errors.length, warnings: warnings.length };
}
