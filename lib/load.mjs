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

// Loads domain definitions from disk and resolves references.
//
// Two kinds of $ref are supported:
//   1. Schema refs inside inputSchema/outputSchema/entities:
//        { "$ref": "#/entities/ProductSummary" }          (same domain)
//        { "$ref": "common#/entities/MonetaryAmount" }    (another domain)
//      Resolved by inlining; the entity name becomes the schema `title`.
//   2. Tool refs inside a domain's `tools` array:
//        { "$ref": "common#cancel_reservation", "description": "optional override" }
//      The referenced tool is resolved in its origin domain, then `title` and
//      `description` may be overridden.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOMAINS_DIR = path.join(ROOT, 'domains');
export const DOMAIN_ID_RE = /^[a-z][a-z0-9-]{1,40}$/;

const exists = async (p) => stat(p).then(() => true, () => false);

/** Returns the ids of all domains (directories containing a domain.json). */
export async function listDomainIds(dir = DOMAINS_DIR) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const ids = [];
  for (const e of entries) {
    if (e.isDirectory() && DOMAIN_ID_RE.test(e.name) && (await exists(path.join(dir, e.name, 'domain.json')))) {
      ids.push(e.name);
    }
  }
  // `common` first so it reads as the foundation in generated docs.
  return ids.sort((a, b) => (a === 'common' ? -1 : b === 'common' ? 1 : a.localeCompare(b)));
}

async function readJson(file, diagnostics, domain) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    diagnostics.push({ level: 'error', code: 'E_JSON', domain, where: path.relative(ROOT, file), message: err.message });
    return null;
  }
}

/**
 * Domains announced as "WIP: Coming soon" (domains/coming-soon.json). They are
 * listed in generated tables but have no tools and are not part of the catalog.
 * @returns {Promise<{ id: string, name: string }[]>}
 */
export async function loadComingSoon(dir = DOMAINS_DIR) {
  const text = await readFile(path.join(dir, 'coming-soon.json'), 'utf8').catch(() => null);
  if (text === null) return [];
  const list = JSON.parse(text);
  return Array.isArray(list) ? list.filter((d) => d && DOMAIN_ID_RE.test(d.id) && typeof d.name === 'string') : [];
}

/** Loads raw domain + eval JSON for every domain. */
export async function loadRaw(dir = DOMAINS_DIR) {
  const diagnostics = [];
  const raw = new Map();
  for (const id of await listDomainIds(dir)) {
    const domain = await readJson(path.join(dir, id, 'domain.json'), diagnostics, id);
    const evalsFile = path.join(dir, id, 'evals.json');
    const evals = (await exists(evalsFile)) ? await readJson(evalsFile, diagnostics, id) : null;
    if (domain) {
      if (domain.id !== id) {
        diagnostics.push({ level: 'error', code: 'E_DOMAIN_ID', domain: id, where: 'domain.json', message: `id "${domain.id}" must equal directory name "${id}"` });
      }
      raw.set(id, { domain, evals });
    }
  }
  return { raw, diagnostics };
}

const REF_SCHEMA_RE = /^(?:([a-z][a-z0-9-]*))?#\/entities\/([A-Za-z][A-Za-z0-9]*)$/;
const REF_TOOL_RE = /^([a-z][a-z0-9-]*)#([a-z][a-z0-9_]*)$/;

/**
 * Inline all $refs in a schema.
 * @returns {object}
 */
function derefSchema(schema, domainId, raw, diagnostics, where, stack = []) {
  if (Array.isArray(schema)) return schema.map((s) => derefSchema(s, domainId, raw, diagnostics, where, stack));
  if (!schema || typeof schema !== 'object') return schema;

  if (typeof schema.$ref === 'string') {
    const m = REF_SCHEMA_RE.exec(schema.$ref);
    const { $ref, ...siblings } = schema;
    if (!m) {
      diagnostics.push({ level: 'error', code: 'E_REF', domain: domainId, where, message: `unsupported $ref "${$ref}"` });
      return siblings;
    }
    const targetDomain = m[1] ?? domainId;
    const name = m[2];
    const key = `${targetDomain}#${name}`;
    if (stack.includes(key)) {
      diagnostics.push({ level: 'error', code: 'E_REF_CYCLE', domain: domainId, where, message: `circular $ref ${[...stack, key].join(' -> ')}` });
      return siblings;
    }
    const entity = raw.get(targetDomain)?.domain?.entities?.[name];
    if (!entity) {
      diagnostics.push({ level: 'error', code: 'E_REF_MISSING', domain: domainId, where, message: `$ref "${$ref}" not found` });
      return siblings;
    }
    const resolved = derefSchema(entity, targetDomain, raw, diagnostics, where, [...stack, key]);
    return { title: name, ...resolved, ...derefSchema(siblings, domainId, raw, diagnostics, where, stack) };
  }

  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'properties' && v && typeof v === 'object') {
      out[k] = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, derefSchema(pv, domainId, raw, diagnostics, where, stack)]));
    } else if (['items', 'additionalProperties', 'anyOf', 'oneOf', 'allOf', 'not'].includes(k)) {
      out[k] = derefSchema(v, domainId, raw, diagnostics, where, stack);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function resolveNativeTool(tool, domainId, raw, diagnostics) {
  const where = `tools.${tool.name}`;
  return {
    ...tool,
    inputSchema: derefSchema(tool.inputSchema, domainId, raw, diagnostics, `${where}.inputSchema`),
    outputSchema: derefSchema(tool.outputSchema, domainId, raw, diagnostics, `${where}.outputSchema`),
    origin: domainId,
    imported: false,
  };
}

/**
 * Resolves every domain: inlines schema refs and imports referenced tools.
 * @returns {{ domains: Map<string, any>, diagnostics: any[] }}
 */
export function resolveCatalog(raw) {
  const diagnostics = [];
  const domains = new Map();

  for (const [id, { domain, evals }] of raw) {
    const tools = [];
    for (const [i, entry] of (domain.tools ?? []).entries()) {
      if (entry && typeof entry.$ref === 'string') {
        const m = REF_TOOL_RE.exec(entry.$ref);
        const src = m && raw.get(m[1])?.domain;
        const target = src?.tools?.find((t) => t.name === m[2] && !t.$ref);
        if (!target) {
          diagnostics.push({ level: 'error', code: 'E_TOOL_REF', domain: id, where: `tools[${i}]`, message: `tool $ref "${entry.$ref}" not found` });
          continue;
        }
        const { $ref, ...overrides } = entry;
        const allowed = ['title', 'description'];
        for (const k of Object.keys(overrides)) {
          if (!allowed.includes(k)) {
            diagnostics.push({ level: 'error', code: 'E_TOOL_REF_OVERRIDE', domain: id, where: `tools[${i}]`, message: `only ${allowed.join('/')} may be overridden on a tool $ref (got "${k}")` });
          }
        }
        const resolved = resolveNativeTool(target, m[1], raw, diagnostics);
        tools.push({ ...resolved, title: overrides.title ?? resolved.title, description: overrides.description ?? resolved.description, imported: true, ref: $ref });
      } else if (entry && typeof entry === 'object') {
        tools.push(resolveNativeTool(entry, id, raw, diagnostics));
      }
    }
    domains.set(id, {
      ...domain,
      tools,
      toolMap: new Map(tools.map((t) => [t.name, t])),
      cujs: domain.cujs ?? [],
      evals: Array.isArray(evals) ? evals : [],
      rawEvals: evals,
    });
  }
  return { domains, diagnostics };
}

/** Convenience: load + resolve everything. */
export async function loadCatalog(dir = DOMAINS_DIR) {
  const { raw, diagnostics: d1 } = await loadRaw(dir);
  const { domains, diagnostics: d2 } = resolveCatalog(raw);
  return { raw, domains, diagnostics: [...d1, ...d2] };
}

/** Load the vendored Schema.org vocabulary snapshot. */
export async function loadSchemaOrg() {
  const snap = JSON.parse(await readFile(path.join(ROOT, 'vendor/schemaorg-terms.json'), 'utf8'));
  return { ...snap, propertySet: new Set(snap.properties) };
}

/** True when `type` is `ancestor` or a (transitive) subclass of it. */
export function isSubclassOf(schemaOrg, type, ancestor) {
  const seen = new Set();
  const queue = [type];
  while (queue.length) {
    const t = queue.shift();
    if (t === ancestor) return true;
    if (seen.has(t)) continue;
    seen.add(t);
    queue.push(...(schemaOrg.types[t] ?? []));
  }
  return false;
}
