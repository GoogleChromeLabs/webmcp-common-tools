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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registerDomainTools, ToolError } from '../runtime/register.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const catalog = {
  domains: [{
    id: 'shop',
    tools: [
      { name: 'search_products', title: 'Search', description: 'd', inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }, annotations: { readOnlyHint: true, untrustedContentHint: false, consequentialHint: false }, outputSchema: {}, examples: [] },
      { name: 'place_order', title: 'Place', description: 'd', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: false, untrustedContentHint: false, consequentialHint: true } },
    ],
  }],
};

function fakeModelContext() {
  const tools = new Map();
  return {
    tools,
    registerTool(init, opts) {
      tools.set(init.name, { init, opts });
      return Promise.resolve();
    },
  };
}

test('registers only implemented tools with spec fields only', async () => {
  const mc = fakeModelContext();
  const names = await registerDomainTools(mc, catalog, 'shop', { search_products: async ({ query }) => ({ items: [query] }) });
  assert.deepEqual(names, ['search_products']);
  const { init } = mc.tools.get('search_products');
  assert.deepEqual(Object.keys(init).sort(), ['annotations', 'description', 'execute', 'inputSchema', 'name', 'title']);
  assert.deepEqual(await init.execute({ query: 'x' }, {}), { items: ['x'] });
});

test('invalid input returns INVALID_ARGUMENT without calling implementation', async () => {
  const mc = fakeModelContext();
  let called = false;
  await registerDomainTools(mc, catalog, 'shop', { search_products: async () => { called = true; } });
  const r = await mc.tools.get('search_products').init.execute({}, {});
  assert.equal(r.error.code, 'INVALID_ARGUMENT');
  assert.equal(called, false);
});

test('errors are enveloped and internals are not leaked', async () => {
  const mc = fakeModelContext();
  const seen = [];
  await registerDomainTools(mc, catalog, 'shop', {
    search_products: async () => { throw new Error('db at 10.0.0.5 exploded'); },
    place_order: async () => { throw new ToolError('USER_ACTION_REQUIRED', 'Confirm payment in the page'); },
  }, { onError: (e, name) => seen.push(name) });
  const r1 = await mc.tools.get('search_products').init.execute({ query: 'x' }, {});
  assert.equal(r1.error.code, 'INTERNAL');
  assert.ok(!JSON.stringify(r1).includes('10.0.0.5'));
  assert.deepEqual(seen, ['search_products']);
  const r2 = await mc.tools.get('place_order').init.execute({}, {});
  assert.equal(r2.error.code, 'USER_ACTION_REQUIRED');
});

test('unknown implementations and domains throw', async () => {
  await assert.rejects(registerDomainTools(fakeModelContext(), catalog, 'shop', { serch_products: async () => {} }), /serch_products/);
  await assert.rejects(registerDomainTools(fakeModelContext(), catalog, 'nope', {}), /Unknown domain/);
  await assert.rejects(registerDomainTools({}, catalog, 'shop', {}), /WebMCP is not available/);
});

test('signal is forwarded for unregistration', async () => {
  const mc = fakeModelContext();
  const ac = new AbortController();
  await registerDomainTools(mc, catalog, 'shop', { search_products: async () => ({}) }, { signal: ac.signal });
  assert.equal(mc.tools.get('search_products').opts.signal, ac.signal);
});

// ---- CLI argument safety ----------------------------------------------------
const run = (script, args) => spawnSync(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });

test('CLIs reject path traversal in --domain', () => {
  for (const script of ['validate.mjs', 'analyze.mjs', 'eval.mjs']) {
    const r = run(script, ['--domain', '../../etc']);
    assert.equal(r.status, 2, `${script} should reject traversal`);
    assert.match(r.stderr, /Unknown domain/);
  }
});

test('eval CLI rejects unknown backends, invalid flags, unmatched cases, and unsafe report-dir paths', () => {
  assert.equal(run('eval.mjs', ['--backend', 'nope']).status, 2);
  assert.equal(run('eval.mjs', ['--report-dir', '../../tmp']).status, 2);
  assert.equal(run('eval.mjs', ['--report-dir', '.']).status, 2);
  assert.equal(run('eval.mjs', ['--report-dir', '']).status, 2);
  assert.equal(run('eval.mjs', ['--domain', 'common', '--case', 'no-such-case']).status, 2);
  assert.equal(run('eval.mjs', ['--domain', 'common', '--case', '']).status, 2);
  assert.equal(run('eval.mjs', ['--domain', 'common', '--model', '']).status, 2);
  assert.equal(run('eval.mjs', ['--domain', 'common', '--runs', '2abc']).status, 2);
  assert.equal(run('eval.mjs', ['--domain', 'common', '--concurrency', '0']).status, 2);
});
