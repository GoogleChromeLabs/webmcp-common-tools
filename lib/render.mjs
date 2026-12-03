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

// Rendering helpers for generated documentation.
import { domainMetrics } from './graph.mjs';
import { toolTokens } from './tokens.mjs';

const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Compact type string for a JSON Schema. */
export function typeStr(schema, depth = 0) {
  if (!schema || typeof schema !== 'object') return 'any';
  if (schema.enum) {
    const vals = schema.enum.map((v) => JSON.stringify(v));
    return vals.length > 8 ? `${vals.slice(0, 8).join(' \\| ')} \\| …` : vals.join(' \\| ');
  }
  if (schema.anyOf || schema.oneOf) return (schema.anyOf ?? schema.oneOf).map((s) => typeStr(s, depth + 1)).join(' \\| ');
  const t = Array.isArray(schema.type) ? schema.type.join(' \\| ') : schema.type;
  if (t === 'array') return `${typeStr(schema.items, depth + 1)}[]`;
  if (t === 'object') {
    if (schema.title) return schema.title;
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object' && !schema.properties) {
      return `{ [key]: ${typeStr(schema.additionalProperties, depth + 1)} }`;
    }
    if (depth > 0 && schema.properties) return 'object';
    return 'object';
  }
  if (t === 'string' && schema.format) return `string (${schema.format})`;
  return t ?? 'any';
}

/** Plain (non-markdown-escaped) TypeScript-ish signature type. */
export function sigType(schema, depth = 0) {
  if (!schema || typeof schema !== 'object') return 'any';
  if (schema.enum) return schema.enum.length > 10 ? 'string' : schema.enum.map((v) => JSON.stringify(v)).join('|');
  if (schema.anyOf || schema.oneOf) return (schema.anyOf ?? schema.oneOf).map((s) => sigType(s, depth + 1)).join('|');
  const t = Array.isArray(schema.type) ? schema.type.join('|') : schema.type;
  if (t === 'array') {
    const inner = sigType(schema.items, depth + 1);
    return inner.includes('|') ? `(${inner})[]` : `${inner}[]`;
  }
  if (t === 'object') {
    if (schema.title && depth > 0) return schema.title;
    if (schema.properties && Object.keys(schema.properties).length) {
      if (depth > 2) return 'object';
      const req = new Set(schema.required ?? []);
      return `{ ${Object.entries(schema.properties).map(([k, v]) => `${k}${req.has(k) ? '' : '?'}: ${sigType(v, depth + 1)}`).join(', ')} }`;
    }
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') return `Record<string, ${sigType(schema.additionalProperties, depth + 1)}>`;
    return '{}';
  }
  if (t === 'integer') return 'integer';
  return t ?? 'any';
}

function* flattenFields(schema, prefix = '', depth = 0, parentRequired = true) {
  if (!schema?.properties) return;
  const req = new Set(schema.required ?? []);
  for (const [k, v] of Object.entries(schema.properties)) {
    const name = `${prefix}${k}`;
    yield { name, schema: v, required: parentRequired && req.has(k) };
    if (depth >= 2) continue;
    if (v.type === 'object' && v.properties) yield* flattenFields(v, `${name}.`, depth + 1, parentRequired && req.has(k));
    if (v.type === 'array' && v.items?.type === 'object' && v.items.properties) yield* flattenFields(v.items, `${name}[].`, depth + 1, false);
  }
}

function describeParam(p) {
  const bits = [];
  if (p.description) bits.push(p.description);
  if (p.default !== undefined) bits.push(`Default \`${JSON.stringify(p.default)}\`.`);
  if (p.minimum !== undefined || p.maximum !== undefined) bits.push(`Range ${p.minimum ?? '…'}–${p.maximum ?? '…'}.`);
  return esc(bits.join(' '));
}

const badges = (tool) => {
  const a = tool.annotations ?? {};
  const b = [];
  b.push(a.readOnlyHint ? '🔍 read-only' : '✏️ mutating');
  if (a.consequentialHint) b.push('⚠️ consequential');
  if (a.untrustedContentHint) b.push('🧪 untrusted content');
  if (tool.requiresAuth) b.push('🔐 sign-in');
  return b.join(' · ');
};

const bindingStr = (args = {}) =>
  Object.keys(args).length
    ? `{ ${Object.entries(args).map(([k, v]) => `${k}: ${typeof v === 'string' && v.startsWith('$') ? v : JSON.stringify(v)}`).join(', ')} }`
    : '';

/** Edges actually traversed by CUJs: data bindings ($steps.N) and state preconditions. */
export function cujEdges(domain) {
  const edges = new Map(); // "from->to" -> Set(labels)
  const entry = new Set();
  const add = (from, to, label) => {
    const k = `${from}->${to}`;
    if (!edges.has(k)) edges.set(k, new Set());
    if (label) edges.get(k).add(label);
  };
  for (const cuj of domain.cujs) {
    const path = cuj.path ?? [];
    path.forEach((step, i) => {
      if (i === 0) entry.add(step.tool);
      const walk = (v, key) => {
        if (typeof v === 'string' && v.startsWith('$steps.')) {
          const n = Number(v.split('.')[1]);
          if (path[n]) add(path[n].tool, step.tool, key);
        } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
        else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k));
      };
      Object.entries(step.args ?? {}).forEach(([k, v]) => walk(v, k));
      const tool = domain.toolMap.get(step.tool);
      for (const pre of tool?.preconditions ?? []) {
        const src = path.slice(0, i).reverse().find((s) => (domain.toolMap.get(s.tool)?.effects ?? []).includes(pre));
        if (src) add(src.tool, step.tool, pre);
      }
    });
  }
  return { edges, entry };
}

function mermaidGraph(domain) {
  const { edges, entry } = cujEdges(domain);
  const lines = ['```mermaid', 'flowchart LR', '  user(("user intent"))'];
  for (const t of domain.tools) {
    const a = t.annotations ?? {};
    const cls = a.consequentialHint ? 'consequential' : a.readOnlyHint ? 'read' : 'write';
    lines.push(`  ${t.name}["${t.name}"]:::${cls}`);
  }
  for (const t of entry) lines.push(`  user --> ${t}`);
  for (const [k, labels] of edges) {
    const [from, to] = k.split('->');
    lines.push(labels.size ? `  ${from} -->|${[...labels].join(', ')}| ${to}` : `  ${from} --> ${to}`);
  }
  lines.push('  classDef read fill:#e8f1ff,stroke:#3b82f6,color:#1e3a8a');
  lines.push('  classDef write fill:#f0fdf4,stroke:#22c55e,color:#14532d');
  lines.push('  classDef consequential fill:#fef2f2,stroke:#ef4444,color:#7f1d1d');
  for (const t of domain.tools.filter((x) => x.imported)) lines.push(`  style ${t.name} stroke-dasharray: 4 3`);
  lines.push('```');
  return lines.join('\n');
}

/** Per-domain README.md */
export function renderDomainReadme(domain) {
  const m = domainMetrics(domain);
  const out = [];
  out.push(`# ${domain.name}`, '', '<!-- Generated by `npm run generate` from domain.json. Do not edit by hand. -->', '');
  out.push(domain.summary, '');
  out.push(`**Example origins:** ${(domain.exampleOrigins ?? []).join(', ')}  `);
  out.push(`**Schema.org types:** ${(domain.schemaOrgTypes ?? []).map((t) => `[\`${t}\`](https://schema.org/${t})`).join(', ')}  `);
  if (domain.vocabularyExtensions?.length) {
    out.push(`**Vocabulary extensions:** ${domain.vocabularyExtensions.map((e) => `\`${e.term}\` — ${esc(e.rationale)}`).join('; ')}  `);
  }
  out.push('');
  out.push(`| Tools | Tool-list tokens (est.) | CUJs | Avg calls / CUJ | CUJs ≤ 3 calls |`, '|---:|---:|---:|---:|---:|');
  out.push(`| ${m.tools} | ${m.toolListTokens} | ${m.cujCount} | ${m.avgCalls.toFixed(2)} | ${m.pctWithin3}% |`, '');

  out.push('## Tool graph', '');
  out.push('Nodes are tools; edges are the hops taken by the CUJs below. An edge label is the param (or state) the next tool takes from the previous tool\'s result. Blue = read-only, green = mutating, red = consequential, dashed = shared from another domain.', '');
  out.push(mermaidGraph(domain), '');

  out.push('## Critical user journeys', '');
  out.push('| CUJ | Prevalence | Calls | Est. tokens | Optimal path |', '|---|---|---:|---:|---|');
  for (const c of m.cujs) out.push(`| [${esc(c.title)}](#cuj-${c.id}) | ${c.prevalence} | ${c.calls} | ${c.estTokens} | \`${c.path.join(' → ')}\` |`);
  out.push('');
  for (const cuj of domain.cujs) {
    out.push(`### <a id="cuj-${cuj.id}"></a>${cuj.title}`, '');
    if (cuj.description) out.push(cuj.description, '');
    if (cuj.userProvides?.length) out.push(`User provides: ${cuj.userProvides.map((u) => `\`${u}\``).join(', ')}`, '');
    cuj.path.forEach((s, i) => out.push(`${i + 1}. \`${s.tool}(${bindingStr(s.args)})\``));
    out.push('');
  }

  out.push('## Tools', '');
  out.push('| Tool | Purpose | Annotations |', '|---|---|---|');
  for (const t of domain.tools) out.push(`| [\`${t.name}\`](#tool-${t.name}) | ${esc(t.title)} | ${badges(t)} |`);
  out.push('');
  for (const t of domain.tools) {
    out.push(`### <a id="tool-${t.name}"></a>\`${t.name}\``, '');
    out.push(`> ${esc(t.description)}`, '');
    const so = t.schemaOrg ?? {};
    out.push(`${badges(t)} · Schema.org: ${so.action ? `[\`${so.action}\`](https://schema.org/${so.action}) → ` : ''}${so.object ? `\`${so.object}\`` : '—'} · ~${toolTokens(t)} tokens${t.imported ? ` · shared from \`${t.ref}\`` : ''}`, '');
    const props = t.inputSchema?.properties ?? {};
    const req = new Set(t.inputSchema?.required ?? []);
    if (Object.keys(props).length) {
      out.push('**Parameters**', '', '| Name | Type | Required | Description |', '|---|---|:---:|---|');
      for (const [k, p] of Object.entries(props)) out.push(`| \`${k}\` | ${typeStr(p)} | ${req.has(k) ? '✓' : ''} | ${describeParam(p)} |`);
      out.push('');
    } else {
      out.push('**Parameters:** none', '');
    }
    const fields = [...flattenFields(t.outputSchema)];
    if (fields.length) {
      out.push('**Returns**', '', '| Field | Type | Always | Description |', '|---|---|:---:|---|');
      for (const f of fields) out.push(`| \`${f.name}\` | ${typeStr(f.schema)} | ${f.required ? '✓' : ''} | ${esc(f.schema.description)} |`);
      out.push('');
    }
    if ((t.preconditions ?? []).length || (t.effects ?? []).length) {
      out.push(`Planning: requires ${(t.preconditions ?? []).map((x) => `\`${x}\``).join(', ') || '—'}; produces ${(t.effects ?? []).map((x) => `\`${x}\``).join(', ') || '—'}.`, '');
    }
    const ex = t.examples?.[0];
    if (ex) {
      out.push('<details><summary>Example</summary>', '', '```json', JSON.stringify({ input: ex.input, output: ex.output }, null, 2), '```', '', '</details>', '');
    }
  }

  out.push('## Registering these tools', '');
  out.push('```js', `import catalog from 'webmcp-common-tools/catalog.json' with { type: 'json' };`, `import { registerDomainTools } from 'webmcp-common-tools/runtime';`, '', `await registerDomainTools(document.modelContext, catalog, '${domain.id}', {`);
  const first = domain.tools.find((t) => !t.imported) ?? domain.tools[0];
  out.push(`  ${first.name}: async (input, { signal }) => { /* call your backend */ },`, '  // ...one implementation per tool you support', '});', '```', '');
  return out.join('\n');
}

/** Compact reference for the Agent Skill (token-efficient signatures). */
export function renderSkillReference(domain) {
  const m = domainMetrics(domain);
  const out = [`# ${domain.name} (\`${domain.id}\`)`, '', domain.summary, ''];
  out.push(`Examples: ${(domain.exampleOrigins ?? []).join(', ')}. Schema.org: ${(domain.schemaOrgTypes ?? []).join(', ')}.`, '');
  if (domain.vocabularyExtensions?.length) out.push(`Extensions: ${domain.vocabularyExtensions.map((e) => `${e.term} (${e.rationale})`).join('; ')}`, '');
  out.push('## Tools', '', 'Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.', '', '```ts');
  for (const t of domain.tools) {
    const a = t.annotations ?? {};
    const flags = [a.readOnlyHint ? 'R' : 'W', a.consequentialHint ? 'C' : '', a.untrustedContentHint ? 'U' : '', t.requiresAuth ? 'A' : ''].filter(Boolean).join('');
    const props = t.inputSchema?.properties ?? {};
    const req = new Set(t.inputSchema?.required ?? []);
    const params = Object.entries(props).map(([k, p]) => `${k}${req.has(k) ? '' : '?'}: ${sigType(p, 1)}`).join(', ');
    out.push(`// [${flags}] ${t.description}${t.imported ? ` (shared: ${t.ref})` : ''}`);
    out.push(`${t.name}(${params}) => ${sigType(t.outputSchema, 0)}`, '');
  }
  out.push('```', '');
  const entities = collectEntities(domain);
  if (entities.size) {
    out.push('## Entities', '', '```ts');
    for (const [name, schema] of entities) out.push(`type ${name} = ${sigType({ ...schema, title: undefined }, 0)}`);
    out.push('```', '');
  }
  out.push('## CUJs (optimal paths)', '');
  for (const cuj of domain.cujs) {
    const c = m.cujs.find((x) => x.id === cuj.id);
    out.push(`- **${cuj.title}** (${cuj.prevalence}, ${c.calls} call${c.calls === 1 ? '' : 's'}): ${cuj.path.map((s) => `\`${s.tool}(${bindingStr(s.args)})\``).join(' → ')}`);
  }
  out.push('');
  return out.join('\n');
}

function collectEntities(domain) {
  const found = new Map();
  const walk = (s, depth = 0) => {
    if (!s || typeof s !== 'object' || depth > 8) return;
    if (s.title && s.type === 'object' && s.properties && !found.has(s.title)) found.set(s.title, s);
    for (const v of Object.values(s.properties ?? {})) walk(v, depth + 1);
    if (s.items) walk(s.items, depth + 1);
    for (const k of ['anyOf', 'oneOf']) for (const x of s[k] ?? []) walk(x, depth + 1);
  };
  for (const t of domain.tools) walk(t.outputSchema);
  return found;
}

export const COMING_SOON_LABEL = 'WIP: Coming soon';

/** Published domains plus coming-soon placeholders (`comingSoon: true`), `common` first, then by id. */
export function withComingSoon(domains, comingSoon = []) {
  const all = [...domains, ...comingSoon.map((d) => ({ ...d, comingSoon: true }))];
  return all.sort((a, b) => (a.id === 'common' ? -1 : b.id === 'common' ? 1 : a.id.localeCompare(b.id)));
}

/** docs/catalog.md */
export function renderCatalog(domains, comingSoon = []) {
  const out = ['# Catalog', '', '<!-- Generated by `npm run generate`. Do not edit. -->', ''];
  out.push('| Domain | Tools | CUJs | Avg calls / CUJ | Tool-list tokens |', '|---|---:|---:|---:|---:|');
  const all = withComingSoon(domains, comingSoon);
  for (const d of all) {
    if (d.comingSoon) {
      out.push(`| ${esc(d.name)} _(${COMING_SOON_LABEL})_ | — | — | — | — |`);
      continue;
    }
    const m = domainMetrics(d);
    out.push(`| [${d.name}](../domains/${d.id}/README.md) | ${m.tools} | ${m.cujCount} | ${m.avgCalls.toFixed(2)} | ${m.toolListTokens} |`);
  }
  out.push('');
  for (const d of all) {
    if (d.comingSoon) {
      out.push(`## ${esc(d.name)}`, '', `_${COMING_SOON_LABEL}._`, '');
      continue;
    }
    out.push(`## [${d.name}](../domains/${d.id}/README.md)`, '');
    for (const t of d.tools) out.push(`- \`${t.name}\` — ${esc(t.title)}${t.imported ? ` _(shared: ${t.ref})_` : ''}`);
    out.push('');
  }
  return out.join('\n');
}

/** dist/catalog.json */
export function buildCatalogJson(domains, version, comingSoon = []) {
  return {
    $comment: 'Generated by `npm run generate`. Source of truth: domains/*/domain.json.',
    version,
    domains: domains.map((d) => ({
      id: d.id,
      name: d.name,
      summary: d.summary,
      exampleOrigins: d.exampleOrigins,
      schemaOrgTypes: d.schemaOrgTypes,
      vocabularyExtensions: d.vocabularyExtensions ?? [],
      tools: d.tools.map((t) => {
        const { origin, imported, ref, ...rest } = t;
        return imported ? { ...rest, sharedFrom: ref } : rest;
      }),
      cujs: d.cujs,
    })),
    comingSoon: comingSoon.map((d) => ({ id: d.id, name: d.name, status: COMING_SOON_LABEL })),
  };
}

/** Root README domain table (between markers). */
export function renderReadmeTable(domains, comingSoon = []) {
  const rows = ['| Domain | Tools | CUJs | Example origins |', '|---|---:|---:|---|'];
  for (const d of withComingSoon(domains, comingSoon)) {
    if (d.comingSoon) {
      rows.push(`| ${esc(d.name)} | — | — | _${COMING_SOON_LABEL}_ |`);
      continue;
    }
    rows.push(`| [${d.name}](domains/${d.id}/README.md) | ${d.tools.length} | ${d.cujs.length} | ${(d.exampleOrigins ?? []).slice(0, 4).join(', ')} |`);
  }
  return rows.join('\n');
}
