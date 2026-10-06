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
import { matches, matchArgs, exampleFor } from '../lib/matchers.mjs';
import { validate } from '../lib/jsonschema.mjs';
import { resolve, shopDomain, obj } from './fixtures.mjs';

test('matchers', () => {
  assert.ok(matches('Lisbon', ' lisbon '));
  assert.ok(matches({ $regex: 'pega' }, 'Nike Pegasus'));
  assert.ok(!matches({ $eq: 'A' }, 'a'));
  assert.ok(matches({ $contains: 'wat' }, 'Waterproof'));
  assert.ok(matches({ $contains: 'b' }, ['a', 'b']));
  assert.ok(matches({ $oneOf: ['x', { $exists: false }] }, undefined));
  assert.ok(matches({ $gte: 4 }, 4.5) && !matches({ $gte: 4 }, 3));
  assert.ok(matches({ $gte: '2026-10-01' }, '2026-10-12'));
  assert.ok(matches({ size: '10' }, { size: '10', color: 'Black' }));
  assert.ok(!matches({ size: '10' }, { size: '9' }));
  assert.ok(matches({ $not: { $eq: 1 } }, 2));
  assert.ok(matches({ $regex: 'x', $example: 'x' }, 'x'));
  assert.throws(() => matches({ $bogus: 1 }, 1));
});

test('matchArgs reports misses', () => {
  const r = matchArgs({ a: 1, b: { $regex: 'z' } }, { a: 1, b: 'y' });
  assert.equal(r.ok, false);
  assert.deepEqual(r.misses, ['b']);
});

test('exampleFor derives concrete values', () => {
  assert.equal(exampleFor({ $regex: 'running shoes' }), 'running shoes');
  assert.equal(exampleFor({ $regex: '^\\d+$' }), undefined);
  assert.equal(exampleFor({ $regex: '^\\d+$', $example: '12' }), '12');
  assert.deepEqual(exampleFor({ size: '10', q: { $eq: 3 } }), { size: '10', q: 3 });
  assert.equal(exampleFor({ $oneOf: ['a', 'b'] }), 'a');
});

test('jsonschema validator', () => {
  const s = obj({ a: { type: 'integer', minimum: 1 }, b: { type: 'string', enum: ['x'] }, d: { type: 'string', format: 'date' } }, ['a']);
  assert.deepEqual(validate(s, { a: 2, b: 'x', d: '2026-01-01' }), []);
  assert.equal(validate(s, {}).length, 1);
  assert.equal(validate(s, { a: 0 }).length, 1);
  assert.equal(validate(s, { a: 1, b: 'y' }).length, 1);
  assert.equal(validate(s, { a: 1, d: 'Jan 1' }).length, 1);
  assert.equal(validate({ type: 'number' }, 3).length, 0);
  assert.equal(validate({ type: 'array', items: { type: 'string' } }, ['a', 1]).length, 1);
});

test('loader inlines local and cross-domain refs and imports tools', () => {
  const base = { id: 'base', name: 'Base', summary: 's', entities: { Money: obj({ price: { type: 'number' } }) }, tools: [
    { name: 'get_money', title: 't', description: 'd', inputSchema: obj({}), outputSchema: obj({ amount: { $ref: '#/entities/Money' } }), annotations: {}, examples: [] },
  ], cujs: [] };
  const d = shopDomain();
  d.tools.push({ $ref: 'base#get_money', description: 'Overridden description' });
  d.entities.Item.properties.cost = { $ref: 'base#/entities/Money' };
  const { domain, diagnostics } = resolve(d, null, [['base', { domain: base, evals: null }]]);
  assert.deepEqual(diagnostics, []);
  const item = domain.toolMap.get('search_products').outputSchema.properties.items.items;
  assert.equal(item.title, 'Item');
  assert.equal(item.properties.cost.title, 'Money');
  const imported = domain.toolMap.get('get_money');
  assert.equal(imported.imported, true);
  assert.equal(imported.description, 'Overridden description');
  assert.equal(imported.outputSchema.properties.amount.title, 'Money', 'imported tool refs resolve in origin domain');
});

test('loader reports missing refs', () => {
  const d = shopDomain();
  d.tools.push({ $ref: 'nowhere#tool_x' });
  d.entities.Item.properties.bad = { $ref: '#/entities/Nope' };
  const { diagnostics } = resolve(d);
  const c = diagnostics.map((x) => x.code);
  assert.ok(c.includes('E_TOOL_REF'));
  assert.ok(c.includes('E_REF_MISSING'));
});
