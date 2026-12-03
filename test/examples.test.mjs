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

// Examples: dev-server path safety and domain files vs the editor JSON Schemas
// in schema/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveSafe } from '../scripts/serve.mjs';
import { listDomainIds, ROOT } from '../lib/load.mjs';
import { validate } from '../lib/jsonschema.mjs';

test('serve: resolveSafe allows only allow-listed files inside the repo', () => {
  assert.equal(resolveSafe('/examples/demo/'), path.join(ROOT, 'examples/demo/index.html'));
  assert.equal(resolveSafe('/dist/catalog.json'), path.join(ROOT, 'dist/catalog.json'));
  for (const bad of [
    '/../package.json',
    '/examples/../package.json',
    '/examples/%2e%2e/%2e%2e/etc/passwd',
    '/examples/..%2f..%2fpackage.json',
    '/package.json',
    '/scripts/serve.mjs',
    '/vendor/.cache/x.json',
    '/examples/demo/index.html%00.js',
    '/examples/%E0%A4%A',
    '/examples/demo/secret.env',
  ]) {
    assert.equal(resolveSafe(bad), null, bad);
  }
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
