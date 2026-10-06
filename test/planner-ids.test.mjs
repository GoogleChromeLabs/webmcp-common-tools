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

// Planner id canonicalization and CUJ-induced requirements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalFact, cujInducedRequirements, planMinimal, validateCuj } from '../lib/graph.mjs';
import { shopDomain, resolve, obj } from './fixtures.mjs';

const ann = { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false };
const codes = (diags) => diags.filter((d) => d.level === 'error').map((d) => d.code);

test('canonicalFact strips role prefixes and plurals only for ids', () => {
  assert.equal(canonicalFact('toAccountId'), 'accountId');
  assert.equal(canonicalFact('fromAccountId'), 'accountId');
  assert.equal(canonicalFact('trackIds'), 'trackId');
  assert.equal(canonicalFact('recipientPersonId'), 'personId');
  assert.equal(canonicalFact('flightOfferId'), 'flightOfferId');
  assert.equal(canonicalFact('toppingId'), 'toppingId'); // "to" not followed by an uppercase letter
  assert.equal(canonicalFact('query'), 'query');
});

test('role-prefixed required ids are satisfied by the base id', () => {
  const d = shopDomain();
  d.tools.push({
    name: 'compare_products',
    title: 'Compare',
    description: 'Compare two products side by side using ids from search.',
    schemaOrg: { action: null, object: 'Product' },
    annotations: { ...ann, readOnlyHint: true },
    inputSchema: obj({ sourceProductId: { type: 'string' }, targetProductId: { type: 'string' } }, ['sourceProductId', 'targetProductId']),
    outputSchema: obj({ summary: { type: 'string' } }),
    examples: [{ input: { sourceProductId: 'p1', targetProductId: 'p2' }, output: { summary: 'x' } }],
  });
  d.cujs.push({
    id: 'compare',
    title: 'Compare',
    prevalence: 'low',
    userProvides: ['query'],
    path: [
      { tool: 'search_products', args: { query: '$user.query' } },
      { tool: 'compare_products', args: { sourceProductId: '$steps.0.items.0.productId', targetProductId: '$steps.0.items.1.productId' } },
    ],
  });
  const { domain } = resolve(d);
  const cuj = domain.cujs.at(-1);
  assert.equal(planMinimal(domain, cuj).length, 2);
  assert.deepEqual(codes(validateCuj(domain, cuj).diags), []);
});

test('array id params require the singular fact and accept bound elements', () => {
  const d = shopDomain();
  d.tools.push({
    name: 'add_to_wishlist',
    title: 'Wishlist',
    description: 'Add one or more products to the wishlist by productIds.',
    schemaOrg: { action: 'AddAction', object: 'Product' },
    annotations: ann,
    inputSchema: obj({ productIds: { type: 'array', items: { type: 'string' }, minItems: 1 } }, ['productIds']),
    outputSchema: obj({ count: { type: 'integer' } }),
    examples: [{ input: { productIds: ['p1'] }, output: { count: 1 } }],
  });
  d.cujs.push({
    id: 'wish',
    title: 'Wish',
    prevalence: 'low',
    userProvides: ['query'],
    path: [
      { tool: 'search_products', args: { query: '$user.query' } },
      { tool: 'add_to_wishlist', args: { productIds: ['$steps.0.items.0.productId'] } },
    ],
  });
  const { domain } = resolve(d);
  const cuj = domain.cujs.at(-1);
  assert.equal(planMinimal(domain, cuj).length, 2);
  assert.deepEqual(codes(validateCuj(domain, cuj).diags), []); // no E_CUJ_BAD_LITERAL for bound array elements
});

test('optional ids bound from an earlier step become CUJ requirements', () => {
  const d = shopDomain();
  // Optional productId: without induction, the planner would say 1 call.
  d.tools.push({
    name: 'contact_support',
    title: 'Support',
    description: 'Open a support chat, optionally about a specific productId.',
    schemaOrg: { action: 'CommunicateAction', object: 'Product' },
    annotations: ann,
    inputSchema: obj({ topic: { type: 'string' }, productId: { type: 'string' } }, ['topic']),
    outputSchema: obj({ chatUrl: { type: 'string' } }),
    examples: [{ input: { topic: 'sizing' }, output: { chatUrl: 'https://x' } }],
  });
  const cuj = {
    id: 'ask',
    title: 'Ask about a product',
    prevalence: 'low',
    userProvides: ['query', 'topic'],
    path: [
      { tool: 'search_products', args: { query: '$user.query' } },
      { tool: 'contact_support', args: { topic: '$user.topic', productId: '$steps.0.items.0.productId' } },
    ],
  };
  d.cujs.push(cuj);
  assert.deepEqual([...cujInducedRequirements(cuj).get('contact_support')], ['productId']);
  const { domain } = resolve(d);
  assert.equal(planMinimal(domain, domain.cujs.at(-1)).length, 2);
  assert.deepEqual(codes(validateCuj(domain, domain.cujs.at(-1)).diags), []);
});
