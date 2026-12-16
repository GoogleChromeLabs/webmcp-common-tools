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

// Native `webmcp-evals` wrapper tests: schema export, mock inheritance,
// CLI argument construction, and whole-catalog format checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TODAY,
  WEBMCP_EVALS_SPEC,
  buildWebmcpEvalsArgs,
  portableSchema,
  prepareWebmcpEvalsSuite,
  resolveWebmcpEvalsBin,
  toWebmcpEvalsSchema,
} from '../scripts/eval.mjs';
import { loadCatalog } from '../lib/load.mjs';
import { shopDomain, resolve } from './fixtures.mjs';

const { domain } = resolve(shopDomain());

const buyCase = {
  name: 'buy-1',
  category: 'cuj',
  cuj: 'buy',
  context: { today: '2026-09-30', note: 'human-only note' },
  messages: [{ role: 'user', type: 'message', content: 'buy x' }],
  expectedCall: [
    { functionName: 'search_products', arguments: { query: { $pattern: '(?iu)x' } } },
    { functionName: 'add_to_cart', arguments: { productId: 'p1' } },
    { functionName: 'place_order', arguments: {} },
  ],
  forbiddenTools: ['get_product'],
};

test('toWebmcpEvalsSchema emits { tools: [...] } with native annotations and portable schemas', () => {
  const schema = toWebmcpEvalsSchema(domain);
  assert.equal(schema.tools.length, domain.tools.length);
  const place = schema.tools.find((t) => t.name === 'place_order');
  assert.deepEqual(place.annotations, { readOnlyHint: false, untrustedContentHint: false, consequentialHint: true });
  assert.equal(place.description, domain.toolMap.get('place_order').description);
  assert.equal(place.inputSchema.examples, undefined);

  const cleaned = portableSchema({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'test',
    $defs: { x: { type: 'string' } },
    examples: [{ limit: 10 }],
    type: 'object',
    properties: {
      limit: { type: 'integer', default: 20 },
      includeAll: { type: 'boolean', default: false },
      offset: { type: 'integer', default: 0 },
      nested: {
        type: 'object',
        properties: {
          currency: { type: 'string', default: 'USD' },
        },
      },
    },
  });
  assert.equal(cleaned.$schema, undefined);
  assert.equal(cleaned.$id, undefined);
  assert.equal(cleaned.$defs, undefined);
  assert.equal(cleaned.examples, undefined);
  assert.equal(cleaned.properties.limit.default, 20);
  assert.equal(cleaned.properties.includeAll.default, false);
  assert.equal(cleaned.properties.offset.default, 0);
  assert.equal(cleaned.properties.nested.properties.currency.default, 'USD');
});

test('prepareWebmcpEvalsSuite strips catalog metadata and inherits default tool mocks', () => {
  const noCalls = {
    name: 'none-1',
    category: 'out-of-scope',
    messages: [{ role: 'user', type: 'message', content: 'what is the capital of France?' }],
    expectedCall: null,
  };
  const unordered = {
    name: 'unord-1',
    category: 'tool-selection',
    messages: [{ role: 'user', type: 'message', content: 'search and inspect' }],
    expectedCall: [
      {
        unordered: [
          { functionName: 'search_products', arguments: { query: 'x' } },
          { functionName: 'get_product', arguments: { productId: 'p1' }, mockOutput: { custom: true } },
        ],
      },
    ],
    mocks: { search_products: { items: [{ productId: 'custom_1' }] } },
  };

  const prepared = prepareWebmcpEvalsSuite(domain, [buyCase, noCalls, unordered]);
  assert.equal(prepared.length, 3);

  const [first, second, third] = prepared;
  assert.equal(first.category, undefined);
  assert.equal(first.cuj, undefined);
  assert.deepEqual(first.context, { today: DEFAULT_TODAY });
  assert.deepEqual(first.expectedCall[0].mockOutput, domain.toolMap.get('search_products').examples[0].output);
  assert.deepEqual(first.mocks.search_products, domain.toolMap.get('search_products').examples[0].output);

  assert.equal(second.expectedCall, null);
  assert.deepEqual(second.context, { today: DEFAULT_TODAY });

  assert.deepEqual(third.expectedCall[0].unordered[0].mockOutput, { items: [{ productId: 'custom_1' }] });
  assert.deepEqual(third.expectedCall[0].unordered[1].mockOutput, { custom: true });
});

test('buildWebmcpEvalsArgs forwards CLI options to webmcp-evals local', () => {
  const cliArgs = buildWebmcpEvalsArgs({
    prefixArgs: ['--yes', 'webmcp-evals'],
    backend: 'vercel',
    model: 'google:gemini-3.5-flash-lite',
    schemaPath: '/tmp/schema.json',
    evalsPath: '/tmp/evals.json',
    promptPath: '/tmp/system-prompt.txt',
    outDir: '/tmp/out',
    concurrency: 6,
    runs: 2,
    maxSteps: 10,
    open: true,
    analyze: true,
  });
  assert.deepEqual(cliArgs, [
    '--yes',
    'webmcp-evals',
    'local',
    '-b',
    'vercel',
    '-t',
    '/tmp/schema.json',
    '-e',
    '/tmp/evals.json',
    '--system-prompt-file',
    '/tmp/system-prompt.txt',
    '--today',
    DEFAULT_TODAY,
    '-c',
    '6',
    '-r',
    '2',
    '-o',
    '/tmp/out',
    '--reporter',
    'console',
    'html',
    'json',
    '-m',
    'google:gemini-3.5-flash-lite',
    '--max-steps',
    '10',
    '--open',
    '--analyze',
  ]);
  const fallback = resolveWebmcpEvalsBin('/nonexistent-root-dir');
  assert.equal(WEBMCP_EVALS_SPEC, 'webmcp-evals@^0.2.2');
  assert.deepEqual(fallback, { command: 'npx', prefixArgs: ['--yes', WEBMCP_EVALS_SPEC] });
});

test('all domain evals.json files are valid native webmcp-evals suites', async () => {
  const countDefaults = (node) => {
    if (Array.isArray(node)) return node.reduce((sum, item) => sum + countDefaults(item), 0);
    if (!node || typeof node !== 'object') return 0;
    let count = Object.prototype.hasOwnProperty.call(node, 'default') ? 1 : 0;
    for (const [k, v] of Object.entries(node)) {
      if (k !== 'default') count += countDefaults(v);
    }
    return count;
  };
  const { domains } = await loadCatalog();
  let totalCases = 0;
  let totalInputDefaults = 0;
  for (const d of domains.values()) {
    const schema = toWebmcpEvalsSchema(d);
    assert.equal(schema.tools.length, d.tools.length);
    for (let i = 0; i < d.tools.length; i++) {
      const rawDefaults = countDefaults(d.tools[i].inputSchema);
      const exportedDefaults = countDefaults(schema.tools[i].inputSchema);
      assert.equal(exportedDefaults, rawDefaults, `${d.id}.${d.tools[i].name} dropped default values`);
      totalInputDefaults += exportedDefaults;
    }
    const prepared = prepareWebmcpEvalsSuite(d);
    assert.equal(prepared.length, d.evals.length);
    for (const e of prepared) {
      assert.ok(typeof e.name === 'string' && e.name.length > 0);
      assert.ok(Array.isArray(e.messages) && e.messages.length >= 1);
      assert.ok(e.expectedCall === null || Array.isArray(e.expectedCall));
      assert.equal(e.category, undefined);
      assert.equal(e.cuj, undefined);
    }
    totalCases += prepared.length;
  }
  assert.ok(totalCases > 0);
  assert.ok(totalInputDefaults > 0);
});
