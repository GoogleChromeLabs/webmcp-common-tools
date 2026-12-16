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

// Core library tests: JSON Schema validator and catalog loader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../lib/jsonschema.mjs';
import { shopDomain, resolve, obj } from './fixtures.mjs';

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
