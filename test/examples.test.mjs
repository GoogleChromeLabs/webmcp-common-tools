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

// Examples: dev-server path safety, demo store outputs vs catalog schemas, and
// domain files vs the editor JSON Schemas in schema/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveSafe } from '../scripts/serve.mjs';
import { createStore } from '../examples/commerce/store.mjs';
import { loadCatalog, listDomainIds, ROOT } from '../lib/load.mjs';
import { validate } from '../lib/jsonschema.mjs';

test('serve: resolveSafe allows only allow-listed files inside the repo', () => {
  assert.equal(resolveSafe('/examples/commerce/'), path.join(ROOT, 'examples/commerce/index.html'));
  assert.equal(resolveSafe('/dist/catalog.json'), path.join(ROOT, 'dist/catalog.json'));
  for (const bad of [
    '/../package.json',
    '/examples/../package.json',
    '/examples/%2e%2e/%2e%2e/etc/passwd',
    '/examples/..%2f..%2fpackage.json',
    '/package.json',
    '/scripts/serve.mjs',
    '/vendor/.cache/x.json',
    '/examples/commerce/index.html%00.js',
    '/examples/%E0%A4%A',
    '/examples/commerce/secret.env',
  ]) {
    assert.equal(resolveSafe(bad), null, bad);
  }
});

test('demo store: every result validates against the commerce outputSchema', async () => {
  const { domains } = await loadCatalog();
  const commerce = domains.get('commerce');
  const schema = (name) => commerce.toolMap.get(name).outputSchema;
  const inSchema = (name) => commerce.toolMap.get(name).inputSchema;
  const { tools } = createStore();
  const check = async (name, input) => {
    assert.deepEqual(validate(inSchema(name), input, `${name}.input`), []);
    const out = await tools[name](input);
    assert.deepEqual(validate(schema(name), out, `${name}.output`), []);
    return out;
  };
  const search = await check('search_products', { query: 'running shoes', sort: 'price_asc' });
  assert.ok(search.items.length >= 3);
  assert.equal(search.items[0].productId, 'p_125');
  await check('get_product', { productId: 'p_123' });
  const added = await check('add_to_cart', { productId: 'p_123', variant: { size: '10', color: 'Black' } });
  await check('get_cart', {});
  await check('update_cart_item', { lineItemId: added.cart.items[0].lineItemId, quantity: 2 });
  const co = await check('begin_checkout', {});
  const placed = await check('place_order', { checkoutId: co.checkoutId });
  await check('list_orders', {});
  await check('track_order', { orderId: placed.orderId });
  await check('cancel_order', { orderId: placed.orderId });
  for (const name of Object.keys(tools)) assert.ok(commerce.toolMap.has(name), `${name} is a catalog tool`);
});

test('demo store: invalid variant raises a ToolError', async () => {
  const { tools } = createStore();
  await assert.rejects(tools.add_to_cart({ productId: 'p_123', variant: { size: '15' } }), (e) => e.code === 'INVALID_ARGUMENT');
});

/** Inline local `#/$defs/*` refs so the repo's small validator can use the schema. */
function inlineDefs(schema) {
  const defs = schema.$defs ?? {};
  const walk = (node, depth = 0) => {
    if (Array.isArray(node)) return node.map((n) => walk(n, depth));
    if (!node || typeof node !== 'object') return node;
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/$defs/') && depth < 20) {
      return walk(defs[node.$ref.slice('#/$defs/'.length)], depth + 1);
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, walk(v, depth)]));
  };
  const { $defs, ...rest } = schema;
  return walk(rest);
}

test('domain.json and evals.json files conform to schema/*.schema.json', async () => {
  const load = async (p) => JSON.parse(await readFile(path.join(ROOT, p), 'utf8'));
  const domainSchema = inlineDefs(await load('schema/domain.schema.json'));
  const evalsSchema = inlineDefs(await load('schema/evals.schema.json'));
  const errors = [];
  for (const id of await listDomainIds()) {
    errors.push(...validate(domainSchema, await load(`domains/${id}/domain.json`), `${id}/domain.json`));
    errors.push(...validate(evalsSchema, await load(`domains/${id}/evals.json`), `${id}/evals.json`));
  }
  assert.deepEqual(errors, []);
});
