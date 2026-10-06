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

// Run behavioral evals.
//
//   npm run eval -- --adapter golden                 # consistency check (CI)
//   GEMINI_API_KEY=... npm run eval -- --adapter gemini --domain commerce
//   OPENAI_API_KEY=... npm run eval -- --adapter openai --model gpt-4.1-mini
//   ANTHROPIC_API_KEY=... npm run eval -- --adapter anthropic
//
// Flags: --domain a,b  --case <id-prefix>  --model <name>  --out <report.md>  --quiet
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { listDomainIds, loadCatalog, ROOT } from '../lib/load.mjs';
import { runCase } from '../lib/eval-runner.mjs';
import { parseCli, red, green, dim, bold } from '../lib/cli.mjs';

const ADAPTERS = {
  golden: () => import('../lib/adapters/golden.mjs'),
  gemini: () => import('../lib/adapters/gemini.mjs'),
  openai: () => import('../lib/adapters/openai.mjs'),
  anthropic: () => import('../lib/adapters/anthropic.mjs'),
};

const known = await listDomainIds();
const args = parseCli(
  {
    domain: { type: 'string' },
    adapter: { type: 'string', default: 'golden' },
    model: { type: 'string' },
    case: { type: 'string' },
    out: { type: 'string' },
    concurrency: { type: 'string', default: '4' },
    quiet: { type: 'boolean', default: false },
  },
  known,
);

if (!Object.hasOwn(ADAPTERS, args.adapter)) {
  console.error(`Unknown adapter "${args.adapter}". Known: ${Object.keys(ADAPTERS).join(', ')}`);
  process.exit(2);
}
if (args.case !== undefined && !/^[a-z0-9-]+$/.test(args.case)) {
  console.error('--case must be a kebab-case id prefix');
  process.exit(2);
}
if (args.model !== undefined && !/^[A-Za-z0-9._:\/-]{1,80}$/.test(args.model)) {
  console.error('--model contains unsupported characters');
  process.exit(2);
}
let outFile;
if (args.out !== undefined) {
  // Reports may only be written inside the repo's reports/ directory.
  const reportsDir = path.join(ROOT, 'reports');
  outFile = path.resolve(reportsDir, path.basename(args.out));
  if (!outFile.startsWith(reportsDir + path.sep) || !outFile.endsWith('.md')) {
    console.error('--out must be a .md file name (written under reports/)');
    process.exit(2);
  }
}

const { default: adapterFactory } = await ADAPTERS[args.adapter]();
const adapter = typeof adapterFactory === 'function' ? adapterFactory({ model: args.model }) : adapterFactory;
const { domains, diagnostics } = await loadCatalog();
const loadErrors = diagnostics.filter((d) => d.level === 'error');
if (loadErrors.length) {
  console.error(red(`Catalog has ${loadErrors.length} load error(s); run npm run validate.`));
  process.exit(1);
}

const jobs = [];
for (const id of args.domains) {
  const domain = domains.get(id);
  for (const c of domain?.evals ?? []) if (!args.case || c.id.startsWith(args.case)) jobs.push({ domain, c });
}

const results = new Array(jobs.length);
let next = 0;
const workers = Array.from({ length: args.adapter === 'golden' ? 1 : Math.max(1, Math.min(16, Number(args.concurrency) || 4)) }, async () => {
  while (next < jobs.length) {
    const i = next++;
    const { domain, c } = jobs[i];
    results[i] = { domain: domain.id, ...(await runCase(domain, c, adapter)) };
    const r = results[i];
    if (!args.quiet || !r.pass) {
      console.log(`${r.pass ? green('PASS') : red('FAIL')} ${r.id} ${dim(`${r.callsMade}/${r.expectedCalls} calls`)}`);
      for (const reason of r.reasons) console.log(`     ${dim('-')} ${reason}`);
    }
  }
});
await Promise.all(workers);

// Summary by domain.
const byDomain = Map.groupBy(results, (r) => r.domain);
const rows = [];
for (const [domain, list] of byDomain) {
  const n = list.length;
  const pass = list.filter((r) => r.pass).length;
  const avg = (f) => list.reduce((s, r) => s + f(r), 0) / n;
  rows.push({
    domain,
    n,
    pass,
    passRate: pass / n,
    efficiency: avg((r) => r.efficiency),
    argAccuracy: avg((r) => r.argAccuracy),
    inputTokens: list.reduce((s, r) => s + (r.usage.inputTokens ?? 0), 0),
    outputTokens: list.reduce((s, r) => s + (r.usage.outputTokens ?? 0), 0),
  });
}
const total = results.length;
const passed = results.filter((r) => r.pass).length;
const pct = (x) => `${Math.round(x * 100)}%`;

console.log(bold(`\n${args.adapter}${adapter.model ? ` (${adapter.model})` : ''}: ${passed}/${total} passed`));
for (const r of rows) {
  console.log(`  ${r.domain.padEnd(24)} ${String(r.pass).padStart(3)}/${String(r.n).padEnd(3)} pass ${pct(r.passRate).padStart(4)}  eff ${pct(r.efficiency).padStart(4)}  args ${pct(r.argAccuracy).padStart(4)}${r.inputTokens ? `  tok ${r.inputTokens}/${r.outputTokens}` : ''}`);
}

if (outFile) {
  const lines = [
    `# Eval report — ${args.adapter}${adapter.model ? ` (${adapter.model})` : ''}`,
    '',
    `${passed}/${total} cases passed.`,
    '',
    '| Domain | Cases | Pass | Pass rate | Call efficiency | Arg accuracy | Input tokens | Output tokens |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...rows.map((r) => `| ${r.domain} | ${r.n} | ${r.pass} | ${pct(r.passRate)} | ${pct(r.efficiency)} | ${pct(r.argAccuracy)} | ${r.inputTokens} | ${r.outputTokens} |`),
    '',
    '## Failures',
    '',
    ...results.filter((r) => !r.pass).flatMap((r) => [`- **${r.id}** — ${r.reasons.join('; ')}`, `  - trajectory: \`${r.trajectory.map((t) => t.tool).join(' → ') || '(none)'}\``]),
    '',
  ];
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(outFile, lines.join('\n'));
  console.log(dim(`\nWrote ${path.relative(ROOT, outFile)}`));
}

process.exit(passed === total ? 0 : 1);
