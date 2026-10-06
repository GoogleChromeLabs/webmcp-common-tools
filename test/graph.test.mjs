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
import { planMinimal, validateCuj, toolFacts, resolveSchemaPath, domainMetrics } from '../lib/graph.mjs';
import { shopDomain, resolve } from './fixtures.mjs';

const codes = (diags) => diags.map((d) => d.code);

test('toolFacts derives id requirements and provisions', () => {
  const { domain } = resolve(shopDomain());
  const f = toolFacts(domain.toolMap.get('search_products'));
  assert.deepEqual([...f.requires], []);
  assert.deepEqual([...f.provides], ['productId']);
  const g = toolFacts(domain.toolMap.get('place_order'));
  assert.deepEqual([...g.requires], ['cart:nonEmpty']);
});

test('planner finds the minimal plan', () => {
  const { domain } = resolve(shopDomain());
  const plan = planMinimal(domain, domain.cujs[0]);
  assert.equal(plan.length, 3);
  assert.deepEqual(plan.plan, ['search_products', 'add_to_cart', 'place_order']);
});

test('valid optimal CUJ has no errors', () => {
  const { domain } = resolve(shopDomain());
  const { diags } = validateCuj(domain, domain.cujs[0]);
  assert.deepEqual(diags.filter((d) => d.level === 'error'), []);
});

test('suboptimal CUJ (redundant get_product) is flagged', () => {
  const d = shopDomain();
  d.cujs = [{
    id: 'buy-slow', title: 'Buy slowly', prevalence: 'high', userProvides: ['query'],
    path: [
      { tool: 'search_products', args: { query: '$user.query' } },
      { tool: 'get_product', args: { productId: '$steps.0.items.0.productId' } },
      { tool: 'add_to_cart', args: { productId: '$steps.1.product.productId' } },
      { tool: 'place_order' },
    ],
  }];
  const { domain } = resolve(d);
  const { diags, optimal } = validateCuj(domain, domain.cujs[0]);
  assert.equal(optimal.length, 3);
  assert.ok(codes(diags).includes('E_CUJ_SUBOPTIMAL'));
});

test('bad bindings, missing args and unmet preconditions are errors', () => {
  const d = shopDomain();
  d.cujs = [{
    id: 'broken', title: 'Broken', prevalence: 'low', userProvides: [],
    path: [
      { tool: 'search_products', args: { query: '$user.query' } },
      { tool: 'add_to_cart', args: { productId: '$steps.0.items.0.nope' } },
      { tool: 'get_product', args: {} },
    ],
  }];
  const { domain } = resolve(d);
  const c = codes(validateCuj(domain, domain.cujs[0]).diags);
  assert.ok(c.includes('E_CUJ_BAD_BINDING'));
  assert.ok(c.includes('E_CUJ_MISSING_ARG'));
});

test('precondition without producer is an error', () => {
  const d = shopDomain();
  d.cujs = [{ id: 'p', title: 'P', prevalence: 'low', userProvides: [], path: [{ tool: 'place_order' }] }];
  const { domain } = resolve(d);
  const c = codes(validateCuj(domain, domain.cujs[0]).diags);
  assert.ok(c.includes('E_CUJ_PRECONDITION'));
});

test('nested bindings resolve and literal ids warn', () => {
  const d = shopDomain();
  d.cujs = [{ id: 'lit', title: 'Literal', prevalence: 'low', userProvides: [], path: [{ tool: 'add_to_cart', args: { productId: 'p1' } }] }];
  const { domain } = resolve(d);
  const { diags } = validateCuj(domain, domain.cujs[0]);
  assert.ok(codes(diags).includes('W_CUJ_LITERAL_ID'));
});

test('resolveSchemaPath walks arrays and objects', () => {
  const { domain } = resolve(shopDomain());
  const s = domain.toolMap.get('search_products').outputSchema;
  assert.equal(resolveSchemaPath(s, ['items', '0', 'productId']).type, 'string');
  assert.equal(resolveSchemaPath(s, ['items', '0', 'missing']), null);
});

test('domainMetrics reports uncovered tools', () => {
  const { domain } = resolve(shopDomain());
  const m = domainMetrics(domain);
  assert.deepEqual(m.uncovered, ['get_product']);
  assert.equal(m.cujs[0].optimal, 3);
});
