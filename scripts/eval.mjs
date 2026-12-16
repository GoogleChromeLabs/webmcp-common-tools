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

// Run domain evals directly through `webmcp-evals local`.
// Resolves `domain.json` `$ref` schemas and inherits default tool mocks from
// `examples[0].output`, then delegates execution and reporting to `webmcp-evals`.
//
// Usage:
//   GEMINI_API_KEY=... npm run eval -- --domain lodging --model google:gemini-3.5-flash-lite
//   OPENAI_API_KEY=... npm run eval -- --domain weather --model openai:gpt-4.1-mini
//   ANTHROPIC_API_KEY=... npm run eval -- --domain lodging --model anthropic:claude-sonnet-4-5
//   npm run eval -- --backend ollama --model qwen2.5:14b --domain weather
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listDomainIds, loadCatalog, ROOT } from '../lib/load.mjs';
import { parseCli, red, dim } from '../lib/cli.mjs';

export const DEFAULT_TODAY = '2026-09-30';
export const WEBMCP_BACKENDS = new Set(['vercel', 'gemini', 'ollama']);
const PKG = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
export const WEBMCP_EVALS_SPEC = `webmcp-evals@${PKG.devDependencies['webmcp-evals']}`;

/** Strip draft-2020-12 keywords that some provider tool-schema compilers reject. */
export function portableSchema(schema) {
  const drop = new Set(['$schema', '$id', 'examples', '$defs']);
  const walk = (s) => {
    if (Array.isArray(s)) return s.map(walk);
    if (!s || typeof s !== 'object') return s;
    const out = {};
    for (const [k, v] of Object.entries(s)) {
      if (drop.has(k)) continue;
      if (k === 'properties' && v && typeof v === 'object') {
        out[k] = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, walk(pv)]));
      } else {
        out[k] = walk(v);
      }
    }
    return out;
  };
  return walk(schema);
}

/** Convert a resolved domain into `webmcp-evals`'s `{ tools: [...] }` schema format. */
export function toWebmcpEvalsSchema(domain) {
  return {
    tools: domain.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: portableSchema(tool.inputSchema),
      outputSchema: tool.outputSchema ? portableSchema(tool.outputSchema) : null,
      ...(tool.annotations ? { annotations: tool.annotations } : {}),
    })),
  };
}

/** Build the domain-level system prompt passed via `--system-prompt-file`. */
export function domainSystemPrompt(domain) {
  return [
    `You are a browser agent acting for a signed-in user on a website (${domain.name}). The website exposes WebMCP tools.`,
    'Fulfill the request using the fewest tool calls. Prefer information already returned by earlier calls over new calls.',
    'If a required detail is missing or ambiguous, ask the user a short clarifying question instead of guessing.',
    'Never perform consequential actions (purchases, cancellations, sending, publishing, payments) unless the user explicitly asked for that action.',
    'If the request is unrelated to this website, answer directly without calling tools.',
  ].join('\n');
}

function attachDefaultMocks(nodes, mocks) {
  if (!Array.isArray(nodes)) return nodes;
  return nodes.map((node) => {
    if (Array.isArray(node.unordered)) return { unordered: attachDefaultMocks(node.unordered, mocks) };
    if (Array.isArray(node.ordered)) return { ordered: attachDefaultMocks(node.ordered, mocks) };
    const copy = structuredClone(node);
    if (copy.mockOutput === undefined && Object.prototype.hasOwnProperty.call(mocks, copy.functionName)) {
      copy.mockOutput = structuredClone(mocks[copy.functionName]);
    }
    return copy;
  });
}

/**
 * Prepare native `domains/<id>/evals.json` cases for `webmcp-evals local`:
 * strips catalog-only metadata (`category`, `cuj`, `context.note`), fills default
 * `context.today`, and inherits default tool mocks from `examples[0].output`.
 */
export function prepareWebmcpEvalsSuite(domain, cases = domain.evals) {
  const defaultMocks = {};
  for (const tool of domain.tools) {
    const out = tool.examples?.[0]?.output;
    if (out !== undefined) defaultMocks[tool.name] = structuredClone(out);
  }
  return cases.map((c) => {
    const mocks = { ...defaultMocks, ...(c.mocks ? structuredClone(c.mocks) : {}) };
    const context = {
      today: c.context?.today ?? DEFAULT_TODAY,
      ...(c.context?.page ? { page: structuredClone(c.context.page) } : {}),
    };
    const { category: _cat, cuj: _cuj, context: _ctx, expectedCall, mocks: _m, ...rest } = c;
    return {
      ...structuredClone(rest),
      context,
      expectedCall: expectedCall === null ? null : attachDefaultMocks(expectedCall, mocks),
      ...(Object.keys(mocks).length ? { mocks } : {}),
    };
  });
}

/** Resolve local `node_modules/.bin/webmcp-evals`, falling back to `npx --yes webmcp-evals@<range>`. */
export function resolveWebmcpEvalsBin(root = ROOT) {
  const localBin = path.join(root, 'node_modules', '.bin', 'webmcp-evals');
  if (existsSync(localBin)) return { command: localBin, prefixArgs: [] };
  return { command: 'npx', prefixArgs: ['--yes', WEBMCP_EVALS_SPEC] };
}

/** Build the argv array passed to `webmcp-evals local`. */
export function buildWebmcpEvalsArgs({
  prefixArgs = [],
  backend = 'vercel',
  model,
  schemaPath,
  evalsPath,
  promptPath,
  outDir,
  concurrency = 4,
  runs = 1,
  maxSteps = 8,
  open = false,
  analyze = false,
}) {
  const cliArgs = [
    ...prefixArgs,
    'local',
    '-b',
    backend,
    '-t',
    schemaPath,
    '-e',
    evalsPath,
    '--system-prompt-file',
    promptPath,
    '--today',
    DEFAULT_TODAY,
    '-c',
    String(concurrency),
    '-r',
    String(runs),
    '-o',
    outDir,
    '--reporter',
    'console',
    'html',
    'json',
  ];
  if (model) cliArgs.push('-m', model);
  if (maxSteps !== undefined) cliArgs.push('--max-steps', String(maxSteps));
  if (open) cliArgs.push('--open');
  if (analyze) cliArgs.push('--analyze');
  return cliArgs;
}

function runInherited(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  const known = await listDomainIds();
  const args = parseCli(
    {
      domain: { type: 'string' },
      backend: { type: 'string', default: 'vercel' },
      model: { type: 'string' },
      case: { type: 'string' },
      runs: { type: 'string', default: '1' },
      'max-steps': { type: 'string', default: '8' },
      concurrency: { type: 'string', default: '4' },
      'report-dir': { type: 'string', default: 'reports' },
      open: { type: 'boolean', default: false },
      analyze: { type: 'boolean', default: false },
    },
    known,
  );

  if (!WEBMCP_BACKENDS.has(args.backend)) {
    console.error(`Unknown --backend "${args.backend}". Valid: ${[...WEBMCP_BACKENDS].join(', ')}`);
    process.exit(2);
  }

  const parsePositiveInt = (raw, flag) => {
    if (!/^[1-9]\d*$/.test(String(raw))) {
      console.error(`${flag} must be a positive integer`);
      process.exit(2);
    }
    return Number.parseInt(raw, 10);
  };

  const runs = parsePositiveInt(args.runs, '--runs');
  const maxSteps = parsePositiveInt(args['max-steps'], '--max-steps');
  const concurrency = parsePositiveInt(args.concurrency, '--concurrency');

  if (args.case !== undefined && !/^[a-z0-9-]+$/.test(args.case)) {
    console.error('--case must match /^[a-z0-9-]+$/');
    process.exit(2);
  }

  if (args.model !== undefined && !/^[A-Za-z0-9._:/-]+$/.test(args.model)) {
    console.error('--model contains unsupported characters');
    process.exit(2);
  }

  const evalsRoot = path.resolve(ROOT, '.evals');
  const reportRoot = path.resolve(evalsRoot, args['report-dir']);
  if (!args['report-dir'] || !reportRoot.startsWith(evalsRoot + path.sep)) {
    console.error('--report-dir must be a relative path inside .evals/');
    process.exit(2);
  }

  const { domains, diagnostics } = await loadCatalog();
  const loadErrors = diagnostics.filter((d) => d.level === 'error');
  if (loadErrors.length) {
    console.error(red(`Catalog has ${loadErrors.length} load error(s); run npm run validate.`));
    process.exit(1);
  }

  const { command, prefixArgs } = resolveWebmcpEvalsBin();
  let matchedCases = 0;
  let failed = false;

  for (const id of args.domains) {
    const domain = domains.get(id);
    const cases = (domain?.evals ?? []).filter((c) => !args.case || c.name.startsWith(args.case));
    if (!cases.length) continue;
    matchedCases += cases.length;

    const workDir = await mkdtemp(path.join(os.tmpdir(), `webmcp-evals-${id}-`));
    const outDir = path.join(reportRoot, id);
    await mkdir(outDir, { recursive: true });

    try {
      const schemaPath = path.join(workDir, 'schema.json');
      const evalsPath = path.join(workDir, 'evals.json');
      const promptPath = path.join(workDir, 'system-prompt.txt');
      await writeFile(schemaPath, `${JSON.stringify(toWebmcpEvalsSchema(domain), null, 2)}\n`);
      await writeFile(evalsPath, `${JSON.stringify(prepareWebmcpEvalsSuite(domain, cases), null, 2)}\n`);
      await writeFile(promptPath, `${domainSystemPrompt(domain)}\n`);

      console.log(dim(`\n=== ${id} (${cases.length} case(s)) ===`));
      const cliArgs = buildWebmcpEvalsArgs({
        prefixArgs,
        backend: args.backend,
        model: args.model,
        schemaPath,
        evalsPath,
        promptPath,
        outDir,
        concurrency,
        runs,
        maxSteps,
        open: args.open,
        analyze: args.analyze,
      });

      const code = await runInherited(command, cliArgs);
      if (code !== 0) failed = true;
    } finally {
      await rm(workDir, { recursive: true, force: true });
    }
  }

  if (!matchedCases) {
    console.error(args.case ? `No eval cases matched --case "${args.case}".` : 'No eval cases matched.');
    process.exit(2);
  }

  if (failed) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
