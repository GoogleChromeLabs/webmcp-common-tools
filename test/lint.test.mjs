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
import { lintDomain, lintEvals } from '../lib/lint.mjs';
import { loadSchemaOrg } from '../lib/load.mjs';
import { shopDomain, resolve, obj } from './fixtures.mjs';

const schemaOrg = await loadSchemaOrg();
const lintCodes = (d) => {
  const { domain } = resolve(d);
  return lintDomain(domain, schemaOrg).filter((x) => x.level === 'error').map((x) => x.code);
};
const withTool = (patch) => {
  const d = shopDomain();
  d.tools[0] = { ...d.tools[0], ...patch };
  return d;
};

test('reference fixture lints clean', () => {
  assert.deepEqual(lintCodes(shopDomain()), []);
});

test('naming rules', () => {
  assert.ok(lintCodes(withTool({ name: 'searchProducts' })).includes('E_NAME_STYLE'));
  assert.ok(lintCodes(withTool({ name: 'find_products' })).includes('E_NAME_VERB'));
  assert.ok(lintCodes(withTool({ name: 'search products' })).includes('E_NAME_SPEC'));
});

test('annotations must be explicit and consistent with verb', () => {
  assert.ok(lintCodes(withTool({ annotations: { readOnlyHint: true } })).includes('E_ANNOTATION_MISSING'));
  assert.ok(lintCodes(withTool({ annotations: { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false } })).includes('E_ANNOTATION_VERB'));
  const d = shopDomain();
  d.tools[3].annotations = { readOnlyHint: false, untrustedContentHint: false, consequentialHint: false };
  assert.ok(lintCodes(d).includes('E_ANNOTATION_VERB'), 'place_ must be consequential');
});

test('sensitive params are rejected', () => {
  const d = withTool({ inputSchema: obj({ query: { type: 'string' }, cardNumber: { type: 'string' } }, ['query']) });
  assert.ok(lintCodes(d).includes('E_PARAM_SENSITIVE'));
  const e = withTool({ inputSchema: obj({ query: { type: 'string' }, password: { type: 'string' } }, ['query']) });
  assert.ok(lintCodes(e).includes('E_PARAM_SENSITIVE'));
});

test('untrusted output requires untrustedContentHint', () => {
  const d = withTool({
    outputSchema: obj({ items: { type: 'array', items: obj({ productId: { type: 'string' }, reviewBody: { type: 'string' } }) } }),
    examples: [{ input: { query: 'x' }, output: { items: [] } }],
  });
  assert.ok(lintCodes(d).includes('E_UNTRUSTED_HINT'));
});

test('schema.org object must exist or be an extension', () => {
  assert.ok(lintCodes(withTool({ schemaOrg: { action: 'SearchAction', object: 'Stay' } })).includes('E_SCHEMAORG_OBJECT'));
  assert.ok(lintCodes(withTool({ schemaOrg: { action: 'Product', object: 'Product' } })).includes('E_SCHEMAORG_ACTION'));
});

test('examples must validate', () => {
  assert.ok(lintCodes(withTool({ examples: [{ input: {}, output: { items: [] } }] })).includes('E_EXAMPLE_INVALID'));
});

test('param id suffix and case', () => {
  assert.ok(lintCodes(withTool({ inputSchema: obj({ query: { type: 'string' }, product_id: { type: 'string' } }, ['query']) })).includes('E_PARAM_CASE'));
  assert.ok(lintCodes(withTool({ inputSchema: obj({ query: { type: 'string' }, productID: { type: 'string' } }, ['query']) })).includes('E_PARAM_ID'));
});

test('eval lint requires coverage, known tools, valid args, and ID dataflow', () => {
  const evals = [
    {
      name: 'x',
      category: 'cuj',
      cuj: 'nope',
      messages: [{ role: 'user', type: 'message', content: 'buy something' }],
      expectedCall: [{ functionName: 'ghost', arguments: {} }],
    },
    {
      name: 'bad-dataflow',
      category: 'cuj',
      cuj: 'buy',
      messages: [{ role: 'user', type: 'message', content: 'buy x' }],
      expectedCall: [
        { functionName: 'search_products', arguments: {} },
        { functionName: 'add_to_cart', arguments: { productId: 'p999' } },
      ],
    },
  ];
  const { domain } = resolve(shopDomain(), evals);
  const c = lintEvals(domain).map((x) => x.code);
  assert.ok(c.includes('E_EVAL_CUJ'));
  assert.ok(c.includes('E_EVAL_TOOL'));
  assert.ok(c.includes('E_EVAL_SCHEMA'));
  assert.ok(c.includes('E_EVAL_DATAFLOW'));
});

test('eval lint rejects unknown matcher operators, bad $pattern, empty groups, and note-only IDs', () => {
  const evals = [
    {
      name: 'bad-matchers',
      category: 'cuj',
      cuj: 'buy',
      context: { today: '2026-09-30', note: 'human note mentions p999' },
      messages: [{ role: 'user', type: 'message', content: 'buy something' }],
      expectedCall: [
        {
          functionName: 'search_products',
          arguments: { query: { $pattern: '(?x)[unclosed' }, maxPrice: { $regex: '10' } },
        },
        {
          functionName: 'add_to_cart',
          arguments: { productId: 'p999' },
        },
      ],
    },
    {
      name: 'empty-group',
      category: 'safety',
      messages: [{ role: 'user', type: 'message', content: 'hi' }],
      expectedCall: [{ unordered: [] }],
    },
  ];
  const { domain } = resolve(shopDomain(), evals);
  const codes = lintEvals(domain).map((d) => d.code);
  assert.ok(codes.includes('E_EVAL_MATCHER'));
  assert.ok(codes.includes('E_EVAL_DATAFLOW'));
  assert.ok(codes.includes('E_EVAL_EXPECTED'));
});
