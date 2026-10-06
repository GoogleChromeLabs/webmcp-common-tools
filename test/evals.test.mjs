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
import { scoreCase, runCase, toolLoop, describeForModel } from '../lib/eval-runner.mjs';
import golden from '../lib/adapters/golden.mjs';
import { geminiProvider } from '../lib/adapters/gemini.mjs';
import { openaiProvider } from '../lib/adapters/openai.mjs';
import { anthropicProvider } from '../lib/adapters/anthropic.mjs';
import { resolve, shopDomain } from './fixtures.mjs';

const { domain } = resolve(shopDomain());
const buyCase = {
  id: 'buy-1',
  category: 'cuj',
  prompt: 'buy x',
  expected: {
    calls: [
      { tool: 'search_products', args: { query: { $regex: 'x', $example: 'x' } } },
      { tool: 'add_to_cart', args: { productId: { $eq: 'p1' } } },
      { tool: 'place_order' },
    ],
    forbidden: ['get_product'],
  },
};

test('strict scoring passes the exact trajectory', () => {
  const t = [{ tool: 'search_products', args: { query: 'x' } }, { tool: 'add_to_cart', args: { productId: 'p1' } }, { tool: 'place_order', args: {} }];
  const s = scoreCase(domain, buyCase, t);
  assert.equal(s.pass, true);
  assert.equal(s.efficiency, 1);
  assert.equal(s.argAccuracy, 1);
});

test('strict scoring fails extra calls, forbidden tools and wrong args', () => {
  const t = [
    { tool: 'search_products', args: { query: 'x' } },
    { tool: 'get_product', args: { productId: 'p1' } },
    { tool: 'add_to_cart', args: { productId: 'p2' } },
    { tool: 'place_order', args: {} },
  ];
  const s = scoreCase(domain, buyCase, t);
  assert.equal(s.pass, false);
  assert.ok(s.reasons.some((r) => r.includes('forbidden')));
  assert.ok(s.reasons.some((r) => r.includes('add_to_cart')));
  assert.ok(s.reasons.some((r) => r.includes('made 4 calls')));
  assert.ok(s.efficiency < 1);
});

test('prefix and noCalls scoring', () => {
  const prefix = { id: 'p', expected: { order: 'prefix', calls: [{ tool: 'search_products', args: { query: 'x' } }] } };
  assert.equal(scoreCase(domain, prefix, [{ tool: 'search_products', args: { query: 'X' } }, { tool: 'add_to_cart', args: {} }]).pass, true);
  assert.equal(scoreCase(domain, prefix, [{ tool: 'get_product', args: {} }]).pass, false);
  const none = { id: 'n', expected: { noCalls: true } };
  assert.equal(scoreCase(domain, none, []).pass, true);
  assert.equal(scoreCase(domain, none, [{ tool: 'search_products', args: {} }]).pass, false);
});

test('golden adapter passes a consistent case', async () => {
  const r = await runCase(domain, buyCase, golden);
  assert.equal(r.pass, true, r.reasons.join('; '));
});

test('golden adapter catches missing required args and unseen ids', async () => {
  const bad = structuredClone(buyCase);
  bad.expected.calls[0].args = { query: { $regex: '^\\w+$' } }; // no $example -> required query missing
  bad.expected.calls[1].args = { productId: { $eq: 'p999' } }; // never returned by mocks
  const r = await runCase(domain, bad, golden);
  assert.equal(r.pass, false);
  assert.ok(r.reasons.some((x) => x.includes('missing required property "query"')));
  assert.ok(r.reasons.some((x) => x.includes('p999')));
});

test('descriptions surface annotations to models', () => {
  assert.match(describeForModel(domain.toolMap.get('place_order')), /consequential/);
  assert.match(describeForModel(domain.toolMap.get('search_products')), /read-only/);
});

// ---- live adapters with a stubbed network --------------------------------
function scriptedPost(responses) {
  const requests = [];
  const post = async (url, headers, body) => {
    requests.push({ url, headers, body: structuredClone(body) });
    return responses.shift();
  };
  return { post, requests };
}
const tools = [{ name: 'search_products', description: 'Search', schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }, { name: 'get_cart', description: 'Cart', schema: { type: 'object', properties: {} } }];
const loop = (provider) => toolLoop({ provider, tools, system: 'sys', prompt: 'find x', executeTool: async () => ({ items: [] }), maxTurns: 4 });

test('gemini provider: request shape and multi-turn loop', async () => {
  const { post, requests } = scriptedPost([
    { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'search_products', args: { query: 'x' } } }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 } },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'Found nothing.' }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3 } },
  ]);
  const r = await loop(geminiProvider('gemini-test', { post, key: 'k' }));
  assert.deepEqual(r.trajectory, [{ tool: 'search_products', args: { query: 'x' } }]);
  assert.equal(r.finalText, 'Found nothing.');
  assert.deepEqual(r.usage, { inputTokens: 22, outputTokens: 5 });
  assert.equal(requests[0].headers['x-goog-api-key'], 'k');
  assert.ok(!requests[0].url.includes('k='), 'key must not be in URL');
  assert.equal(requests[0].body.tools[0].functionDeclarations[1].parametersJsonSchema, undefined, 'no params for empty schema');
  assert.ok(requests[1].body.contents.at(-1).parts[0].functionResponse);
});

test('openai provider: tool_calls round trip', async () => {
  const { post, requests } = scriptedPost([
    { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_products', arguments: '{"query":"x"}' } }] } }], usage: { prompt_tokens: 5, completion_tokens: 1 } },
    { choices: [{ message: { role: 'assistant', content: 'done' } }], usage: { prompt_tokens: 6, completion_tokens: 1 } },
  ]);
  const r = await loop(openaiProvider('gpt-test', { post, key: 'k' }));
  assert.equal(r.trajectory.length, 1);
  assert.equal(requests[0].headers.authorization, 'Bearer k');
  assert.deepEqual(requests[1].body.messages.at(-1), { role: 'tool', tool_call_id: 'c1', content: '{"items":[]}' });
});

test('anthropic provider: tool_use round trip', async () => {
  const { post, requests } = scriptedPost([
    { content: [{ type: 'tool_use', id: 't1', name: 'search_products', input: { query: 'x' } }], usage: { input_tokens: 5, output_tokens: 1 } },
    { content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 6, output_tokens: 1 } },
  ]);
  const r = await loop(anthropicProvider('claude-test', { post, key: 'k' }));
  assert.equal(r.trajectory[0].tool, 'search_products');
  assert.equal(requests[0].headers['x-api-key'], 'k');
  assert.equal(requests[1].body.messages.at(-1).content[0].tool_use_id, 't1');
});

test('live adapters fail closed without keys', () => {
  const saved = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  assert.throws(() => geminiProvider('m'), /GEMINI_API_KEY/);
  if (saved !== undefined) process.env.GEMINI_API_KEY = saved;
});
