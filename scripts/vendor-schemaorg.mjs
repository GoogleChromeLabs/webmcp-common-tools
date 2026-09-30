#!/usr/bin/env node
// Builds vendor/schemaorg-terms.json from the Schema.org JSON-LD release.
//
// Usage:
//   curl -sSfL -o vendor/.cache/schemaorg-current-https.jsonld \
//     https://schema.org/version/latest/schemaorg-current-https.jsonld
//   npm run vendor:schemaorg
//
// The snapshot is committed so validation works offline and deterministically.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'vendor/.cache/schemaorg-current-https.jsonld');
const out = path.join(root, 'vendor/schemaorg-terms.json');

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const local = (id) => String(id).replace(/^schema:/, '');

const raw = JSON.parse(await readFile(src, 'utf8'));
const graph = raw['@graph'];

const types = {};
const properties = new Set();
const enumerationMembers = {};

for (const node of graph) {
  const id = node['@id'];
  if (typeof id !== 'string' || !id.startsWith('schema:')) continue;
  const nodeTypes = asArray(node['@type']);
  if (nodeTypes.includes('rdfs:Class')) {
    types[local(id)] = asArray(node['rdfs:subClassOf']).map((s) => local(s['@id']));
  } else if (nodeTypes.includes('rdf:Property')) {
    properties.add(local(id));
  } else {
    // Enumeration members are typed with their enumeration class, e.g. schema:ItemAvailability.
    for (const t of nodeTypes) {
      if (typeof t === 'string' && t.startsWith('schema:')) {
        enumerationMembers[local(id)] = local(t);
      }
    }
  }
}

const sortObj = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
const snapshot = {
  source: 'https://schema.org/version/latest/schemaorg-current-https.jsonld',
  generatedAt: new Date().toISOString().slice(0, 10),
  counts: {
    types: Object.keys(types).length,
    properties: properties.size,
    enumerationMembers: Object.keys(enumerationMembers).length,
  },
  types: sortObj(types),
  properties: [...properties].sort(),
  enumerationMembers: sortObj(enumerationMembers),
};

await writeFile(out, JSON.stringify(snapshot, null, 0).replace(/\],"/g, '],\n"') + '\n');
console.log(`Wrote ${path.relative(root, out)}:`, snapshot.counts);
