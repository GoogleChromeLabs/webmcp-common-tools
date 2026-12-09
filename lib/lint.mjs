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

// Structural lint for domain definitions and eval files.
import { validate } from './jsonschema.mjs';
function flattenExpectedCalls(nodes) {
  if (!Array.isArray(nodes)) return [];
  const out = [];
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node.unordered)) out.push(...flattenExpectedCalls(node.unordered));
    else if (Array.isArray(node.ordered)) out.push(...flattenExpectedCalls(node.ordered));
    else if (typeof node.functionName === 'string') out.push(node);
  }
  return out;
}
import { isSubclassOf } from './load.mjs';
import { BUDGETS, EVAL_CATEGORIES, PREVALENCE, SENSITIVE_PARAM_PATTERNS, UNTRUSTED_OUTPUT_FIELDS, VERBS } from './vocab.mjs';
import { toolTokens } from './tokens.mjs';

const SPEC_NAME_RE = /^[A-Za-z0-9_.-]{1,128}$/; // WebMCP spec
const STYLE_NAME_RE = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/; // repo convention: verb_noun
const PARAM_RE = /^[a-z][a-zA-Z0-9]*$/;
const pascal = (s) => s.replace(/(^|_)([a-z])/g, (_, __, c) => c.toUpperCase());

function* walkProps(schema, prefix = '', depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 10) return;
  for (const [k, v] of Object.entries(schema.properties ?? {})) {
    yield [prefix + k, k, v];
    yield* walkProps(v, `${prefix}${k}.`, depth + 1);
  }
  if (schema.items) yield* walkProps(schema.items, `${prefix}[].`, depth + 1);
  for (const key of ['anyOf', 'oneOf']) for (const s of schema[key] ?? []) yield* walkProps(s, prefix, depth + 1);
}

/** Lint a single resolved domain. */
export function lintDomain(domain, schemaOrg) {
  const diags = [];
  const push = (level, code, where, message) => diags.push({ level, code, domain: domain.id, where, message });

  // ---- domain metadata -------------------------------------------------
  for (const k of ['id', 'name', 'summary']) if (!domain[k]) push('error', 'E_DOMAIN_FIELD', 'domain', `missing "${k}"`);
  const extensions = new Map((domain.vocabularyExtensions ?? []).map((e) => [e.term, e]));
  for (const e of domain.vocabularyExtensions ?? []) {
    if (!e.rationale) push('error', 'E_EXTENSION_RATIONALE', `vocabularyExtensions.${e.term}`, 'extensions must explain why no Schema.org term fits');
    if (schemaOrg.types[e.term]) push('warning', 'W_EXTENSION_EXISTS', `vocabularyExtensions.${e.term}`, `"${e.term}" already exists in Schema.org; no extension needed`);
  }
  for (const t of domain.schemaOrgTypes ?? []) {
    if (!schemaOrg.types[t] && !extensions.has(t)) push('error', 'E_SCHEMAORG_TYPE', 'schemaOrgTypes', `"${t}" is not a Schema.org type (declare a vocabularyExtension if intentional)`);
  }

  // ---- tools -------------------------------------------------------------
  const seen = new Set();
  for (const tool of domain.tools) {
    const where = `tools.${tool.name}`;
    const verb = tool.name?.split('_')[0];
    if (seen.has(tool.name)) push('error', 'E_TOOL_DUP', where, 'duplicate tool name');
    seen.add(tool.name);
    if (tool.imported) continue; // linted in its origin domain

    if (!SPEC_NAME_RE.test(tool.name ?? '')) push('error', 'E_NAME_SPEC', where, 'name violates WebMCP charset/length [A-Za-z0-9_.-]{1,128}');
    if (!STYLE_NAME_RE.test(tool.name ?? '')) push('error', 'E_NAME_STYLE', where, 'name must be snake_case verb_noun');
    const verbInfo = VERBS[verb];
    if (!verbInfo) push('error', 'E_NAME_VERB', where, `verb "${verb}" is not in the canonical list (lib/vocab.mjs)`);

    if (!tool.title) push('warning', 'W_TITLE', where, 'missing human-readable title');
    const desc = tool.description ?? '';
    if (desc.length < 20) push('error', 'E_DESCRIPTION', where, 'description missing or too short');
    if (desc.length > BUDGETS.descriptionMaxChars) push('error', 'E_DESCRIPTION_LONG', where, `description is ${desc.length} chars (max ${BUDGETS.descriptionMaxChars})`);
    else if (desc.length > BUDGETS.descriptionWarnChars) push('warning', 'W_DESCRIPTION_LONG', where, `description is ${desc.length} chars (aim for <= ${BUDGETS.descriptionWarnChars})`);

    // Annotations: all three hints must be explicit booleans.
    const a = tool.annotations ?? {};
    for (const h of ['readOnlyHint', 'untrustedContentHint', 'consequentialHint']) {
      if (typeof a[h] !== 'boolean') push('error', 'E_ANNOTATION_MISSING', where, `annotations.${h} must be set explicitly (true/false)`);
    }
    if (a.readOnlyHint && a.consequentialHint) push('error', 'E_ANNOTATION_CONFLICT', where, 'a read-only tool cannot be consequential');
    if (verbInfo) {
      if (verbInfo.readOnly !== a.readOnlyHint && typeof a.readOnlyHint === 'boolean') {
        push('error', 'E_ANNOTATION_VERB', where, `verb "${verb}" implies readOnlyHint=${verbInfo.readOnly}`);
      }
      if (verbInfo.consequential === true && a.consequentialHint === false) {
        push('error', 'E_ANNOTATION_VERB', where, `verb "${verb}" commits/spends/publishes; consequentialHint must be true`);
      }
    }
    if (a.readOnlyHint && (tool.effects ?? []).length) push('error', 'E_READONLY_EFFECTS', where, 'read-only tools cannot declare effects');

    // Schema.org mapping.
    const so = tool.schemaOrg ?? {};
    if (!so.object) push('error', 'E_SCHEMAORG_OBJECT', where, 'schemaOrg.object is required');
    else if (!schemaOrg.types[so.object] && !extensions.has(so.object)) push('error', 'E_SCHEMAORG_OBJECT', where, `schemaOrg.object "${so.object}" is not a Schema.org type or declared extension`);
    if (so.action && !(schemaOrg.types[so.action] && isSubclassOf(schemaOrg, so.action, 'Action'))) {
      push('error', 'E_SCHEMAORG_ACTION', where, `schemaOrg.action "${so.action}" is not a Schema.org Action`);
    }

    // Input schema.
    const inp = tool.inputSchema;
    if (!inp || inp.type !== 'object' || typeof inp.properties !== 'object') {
      push('error', 'E_INPUT_SCHEMA', where, 'inputSchema must be {type:"object", properties:{...}}');
    } else {
      for (const r of inp.required ?? []) if (!inp.properties[r]) push('error', 'E_INPUT_REQUIRED', where, `required "${r}" is not a declared property`);
      for (const [pathName, name, p] of walkProps(inp)) {
        if (!PARAM_RE.test(name)) push('error', 'E_PARAM_CASE', where, `param "${pathName}" must be camelCase`);
        if (/(_id|ID)$/.test(name)) push('error', 'E_PARAM_ID', where, `param "${pathName}": use the "...Id" suffix`);
        if (SENSITIVE_PARAM_PATTERNS.some((re) => re.test(name))) push('error', 'E_PARAM_SENSITIVE', where, `param "${pathName}" looks like a credential/secret; never collect these through tools`);
        if (!p.type && !p.enum && !p.anyOf && !p.oneOf && !p.const) push('error', 'E_PARAM_TYPE', where, `param "${pathName}" has no type`);
        const selfDescribing = /Id$/.test(name) || (p.enum && p.enum.length <= 12) || ['limit', 'cursor', 'query'].includes(name);
        if (!pathName.includes('.') && !p.description && !selfDescribing && (inp.required ?? []).includes(name)) {
          push('warning', 'W_PARAM_DESC', where, `param "${name}" has no description`);
        }
      }
      if (['search', 'list'].includes(verb)) {
        const limit = inp.properties.limit;
        if (!limit) push('warning', 'W_LIMIT', where, 'search/list tools should accept a "limit" param');
        else if ((limit.maximum ?? Infinity) > BUDGETS.limitMax) push('warning', 'W_LIMIT', where, `limit.maximum should be <= ${BUDGETS.limitMax}`);
      }
    }

    // Output schema + untrusted content.
    if (!tool.outputSchema || tool.outputSchema.type !== 'object') {
      push('error', 'E_OUTPUT_SCHEMA', where, 'outputSchema (type object) is required to document the return value');
    } else {
      const ugc = [...walkProps(tool.outputSchema)].filter(([, name]) => UNTRUSTED_OUTPUT_FIELDS.has(name)).map(([p]) => p);
      if (ugc.length && a.untrustedContentHint === false) {
        push('error', 'E_UNTRUSTED_HINT', where, `returns third-party/user text (${ugc.slice(0, 3).join(', ')}); set untrustedContentHint: true`);
      }
      for (const [pathName, name] of walkProps(tool.outputSchema)) {
        if (/^(accountNumber|cardNumber|ssn|routingNumber)$/.test(name)) push('error', 'E_OUTPUT_PII', where, `output "${pathName}" exposes a full identifier; return a masked variant (e.g. ${name}Masked)`);
      }
    }

    // Examples validate against schemas.
    if (!tool.examples?.length) push('error', 'E_EXAMPLES', where, 'at least one {input, output} example is required (used for docs and eval mocks)');
    for (const [i, ex] of (tool.examples ?? []).entries()) {
      const ie = validate(tool.inputSchema, ex.input ?? {}, 'input');
      const oe = validate(tool.outputSchema, ex.output ?? {}, 'output');
      for (const e of [...ie, ...oe]) push('error', 'E_EXAMPLE_INVALID', `${where}.examples[${i}]`, e);
    }

    // Planning metadata.
    for (const f of [...(tool.preconditions ?? []), ...(tool.effects ?? [])]) {
      if (!/^[a-z][a-zA-Z]*:[a-zA-Z]+$/.test(f)) push('error', 'E_STATE_TOKEN', where, `state token "${f}" must look like "entity:state" (e.g. cart:nonEmpty)`);
    }

    if (verbInfo && so.action && verbInfo.action && so.action !== verbInfo.action && !isSubclassOf(schemaOrg, so.action, verbInfo.action)) {
      push('warning', 'W_ACTION_VERB', where, `verb "${verb}" usually maps to ${verbInfo.action}, got ${so.action}`);
    }
    // Soft check that the noun matches the Schema.org object (helps catch hotel/stay/property drift).
    const nouns = tool.name.split('_').slice(1).map(pascal);
    const singular = (n) => n.replace(/ies$/, 'y').replace(/s$/, '');
    if (so.object && !nouns.some((n) => so.object.includes(n) || n.includes(so.object) || so.object.includes(singular(n))) && !tool.nounRationale) {
      push('warning', 'W_NOUN_OBJECT', where, `name nouns [${nouns.join(', ')}] don't reflect schemaOrg.object "${so.object}" (add "nounRationale" if intentional)`);
    }
  }

  const native = domain.tools.filter((t) => !t.imported);
  if (native.length + domain.tools.filter((t) => t.imported).length > BUDGETS.toolsPerDomainWarn) {
    push('warning', 'W_TOOL_COUNT', 'tools', `${domain.tools.length} tools (aim for <= ${BUDGETS.toolsPerDomainWarn}; agents pay tokens for every tool)`);
  }
  const tokens = domain.tools.reduce((s, t) => s + toolTokens(t), 0);
  if (tokens > BUDGETS.domainTokensWarn) push('warning', 'W_TOKEN_BUDGET', 'tools', `tool list ~${tokens} tokens (budget ${BUDGETS.domainTokensWarn})`);

  // ---- CUJ metadata (graph validity is in graph.mjs) -------------------
  const cujIds = new Set();
  for (const cuj of domain.cujs) {
    const where = `cujs.${cuj.id}`;
    if (!/^[a-z][a-z0-9-]+$/.test(cuj.id ?? '')) push('error', 'E_CUJ_ID', where, 'CUJ id must be kebab-case');
    if (cujIds.has(cuj.id)) push('error', 'E_CUJ_DUP', where, 'duplicate CUJ id');
    cujIds.add(cuj.id);
    if (!cuj.title) push('error', 'E_CUJ_FIELD', where, 'missing title');
    if (!PREVALENCE.includes(cuj.prevalence)) push('error', 'E_CUJ_FIELD', where, `prevalence must be one of ${PREVALENCE.join('/')}`);
  }
  return diags;
}

const SUPPORTED_MATCHERS = new Set([
  '$eq',
  '$pattern',
  '$contains',
  '$gt',
  '$gte',
  '$lt',
  '$lte',
  '$type',
  '$any',
  '$oneOf',
  '$not',
  '$exists',
]);
const SUPPORTED_INLINE_FLAGS = new Set(['d', 'g', 'i', 'm', 's', 'u', 'v', 'y']);

function validatePatternString(raw, at, push) {
  if (typeof raw !== 'string') {
    push('error', 'E_EVAL_MATCHER', at, '$pattern must be a string');
    return;
  }
  let body = raw;
  let flags = '';
  const m = /^\(\?([a-zA-Z]+)\)/.exec(raw);
  if (m) {
    for (const ch of m[1]) {
      if (!SUPPORTED_INLINE_FLAGS.has(ch)) {
        push('error', 'E_EVAL_MATCHER', at, `unsupported inline flag "(?${m[1]})" in $pattern`);
        return;
      }
      if (!flags.includes(ch)) flags += ch;
    }
    body = raw.slice(m[0].length);
  }
  try {
    new RegExp(body, flags);
  } catch (err) {
    push('error', 'E_EVAL_MATCHER', at, `invalid $pattern regex: ${err.message}`);
  }
}

function validateMatcherValue(value, at, push) {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => validateMatcherValue(item, `${at}[${idx}]`, push));
    return;
  }
  const keys = Object.keys(value);
  const opKeys = keys.filter((k) => k.startsWith('$'));
  if (opKeys.length > 0 && opKeys.length < keys.length) {
    push('error', 'E_EVAL_MATCHER', at, 'cannot mix $ matcher operators with plain object keys');
    return;
  }
  if (opKeys.length === 0) {
    for (const [k, v] of Object.entries(value)) validateMatcherValue(v, `${at}.${k}`, push);
    return;
  }
  for (const k of opKeys) {
    if (!SUPPORTED_MATCHERS.has(k)) {
      push('error', 'E_EVAL_MATCHER', at, `unknown constraint operator "${k}"`);
      continue;
    }
    const v = value[k];
    if (k === '$pattern') validatePatternString(v, at, push);
    else if (k === '$exists' && typeof v !== 'boolean') push('error', 'E_EVAL_MATCHER', at, '$exists must be boolean');
    else if (k === '$oneOf') {
      if (!Array.isArray(v) || v.length === 0) push('error', 'E_EVAL_MATCHER', at, '$oneOf must be a non-empty array');
      else v.forEach((opt, idx) => validateMatcherValue(opt, `${at}.$oneOf[${idx}]`, push));
    } else if (k === '$not' || k === '$contains') {
      validateMatcherValue(v, `${at}.${k}`, push);
    }
  }
}

function validateExpectedCallTree(nodes, at, push) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    push('error', 'E_EVAL_EXPECTED', at, 'expectedCall group must be a non-empty array');
    return;
  }
  for (const [i, node] of nodes.entries()) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      push('error', 'E_EVAL_EXPECTED', at, `expectedCall[${i}] must be a call or group object`);
      continue;
    }
    if ('unordered' in node) validateExpectedCallTree(node.unordered, `${at}[${i}].unordered`, push);
    else if ('ordered' in node) validateExpectedCallTree(node.ordered, `${at}[${i}].ordered`, push);
    else if (typeof node.functionName !== 'string' || !node.functionName) {
      push('error', 'E_EVAL_EXPECTED', at, `expectedCall[${i}] missing functionName`);
    }
  }
}

function* idValues(value, key = '') {
  if (Array.isArray(value)) for (const v of value) yield* idValues(v, key);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* idValues(v, k);
  else if (typeof value === 'string' && /Ids?$/.test(key)) yield [key, value];
}

function isArraySchema(schema) {
  return schema?.type === 'array' || (Array.isArray(schema?.type) && schema.type.includes('array'));
}

function sampleFromPattern(rawPattern) {
  let pattern = rawPattern.replace(/^\(\?[a-zA-Z]+\)/, '');
  pattern = pattern.replace(/\\s\*/g, '').replace(/[\^$]/g, '');
  if (pattern.includes('|')) {
    const first = pattern
      .replace(/^\(\?:/, '')
      .replace(/\)$/, '')
      .split('|')[0]
      .replace(/[()]/g, '');
    if (first && !/[\\[*+?{}()[\]]/.test(first)) return first;
  }
  pattern = pattern.replace(/\\([.*+?^${}()|[\]\\/])/g, '$1');
  if (!/[\\[*+?{}()[\]]/.test(pattern) && pattern.length > 0) return pattern;
  return 'sample';
}

/** Synthesize a concrete value from a native `webmcp-evals` matcher for offline schema & dataflow linting. */
function resolveConcreteValue(value, propSchema) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => resolveConcreteValue(item, propSchema?.items));

  const keys = Object.keys(value);
  const isConstraint = keys.length > 0 && keys.every((k) => k.startsWith('$'));
  if (!isConstraint) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const resolved = resolveConcreteValue(v, propSchema?.properties?.[k]);
      if (resolved !== undefined) out[k] = resolved;
    }
    return out;
  }

  if ('$eq' in value) return value.$eq;
  if ('$exists' in value) {
    if (value.$exists === false) return undefined;
    if (keys.length === 1) {
      if (isArraySchema(propSchema)) return [resolveConcreteValue({ $type: propSchema?.items?.type ?? 'string' }, propSchema?.items)];
      if (propSchema?.enum?.length) return propSchema.enum[0];
      if (propSchema?.type === 'number' || propSchema?.type === 'integer') return 1;
      if (propSchema?.type === 'boolean') return true;
      return 'sample';
    }
  }
  if ('$oneOf' in value && Array.isArray(value.$oneOf)) {
    for (const opt of value.$oneOf) {
      const candidate = resolveConcreteValue(opt, propSchema);
      if (candidate !== undefined) return candidate;
    }
    return undefined;
  }
  if ('$not' in value && keys.length === 1) return undefined;
  if ('$contains' in value) {
    const inner = resolveConcreteValue(value.$contains, isArraySchema(propSchema) ? propSchema?.items : propSchema);
    if (typeof value.$contains !== 'string' || isArraySchema(propSchema)) {
      return inner === undefined ? [] : [inner];
    }
    return inner;
  }
  if ('$gt' in value) return typeof value.$gt === 'number' ? value.$gt + 1 : value.$gt;
  if ('$gte' in value) return value.$gte;
  if ('$lt' in value) return typeof value.$lt === 'number' ? value.$lt - 1 : value.$lt;
  if ('$lte' in value) return value.$lte;
  if ('$pattern' in value && typeof value.$pattern === 'string') return sampleFromPattern(value.$pattern);
  if ('$type' in value) {
    switch (value.$type) {
      case 'number': return 1;
      case 'boolean': return true;
      case 'array': return [];
      case 'object': return {};
      case 'null': return null;
      default: return 'sample';
    }
  }
  if ('$any' in value) return isArraySchema(propSchema) ? ['sample'] : 'sample';
  return undefined;
}

/** Lint a native `webmcp-evals` eval file against its resolved domain (including offline schema & dataflow checks). */
export function lintEvals(domain) {
  const diags = [];
  const push = (level, code, where, message) => diags.push({ level, code, domain: domain.id, where, message });
  if (!domain.rawEvals) {
    push('error', 'E_EVALS_MISSING', 'evals.json', 'every domain needs an evals.json');
    return diags;
  }
  if (!Array.isArray(domain.rawEvals)) {
    push('error', 'E_EVALS_FORMAT', 'evals.json', 'evals.json must be a top-level array of webmcp-evals cases');
    return diags;
  }
  const cujIds = new Set(domain.cujs.map((c) => c.id));
  const covered = new Set();
  const categories = new Set();
  const names = new Set();

  for (const c of domain.evals) {
    const where = `evals.${c.name ?? '(unnamed)'}`;
    if (!c.name || names.has(c.name)) push('error', 'E_EVAL_ID', where, 'missing or duplicate case name');
    if (c.name) names.add(c.name);
    if (!EVAL_CATEGORIES.includes(c.category)) push('error', 'E_EVAL_CATEGORY', where, `category must be one of ${EVAL_CATEGORIES.join('/')}`);
    categories.add(c.category);

    const messages = Array.isArray(c.messages) ? c.messages : [];
    const userPrompt = messages.find((m) => m?.role === 'user' && m?.type === 'message' && m?.content)?.content;
    if (!userPrompt) push('error', 'E_EVAL_PROMPT', where, 'missing user message content');

    if (c.cuj) {
      if (!cujIds.has(c.cuj)) push('error', 'E_EVAL_CUJ', where, `unknown cuj "${c.cuj}"`);
      covered.add(c.cuj);
    }

    const expected = c.expectedCall;
    if (expected !== null) {
      validateExpectedCallTree(expected, where, push);
    }
    const calls = flattenExpectedCalls(expected);
    if (expected !== null && calls.length === 0) {
      push('error', 'E_EVAL_EXPECTED', where, 'expectedCall must contain at least one call (or be null)');
    }
    const requiredCalls = calls.filter((call) => !call.optional).length;
    if (c.matchMode && !['exact', 'prefix'].includes(c.matchMode)) {
      push('error', 'E_EVAL_EXPECTED', where, 'matchMode must be exact/prefix');
    }
    if (c.maxCalls !== undefined && c.maxCalls < requiredCalls) {
      push('error', 'E_EVAL_EXPECTED', where, 'maxCalls is less than the number of required expected calls');
    }

    // Track model-visible text only (exclude human-only `context.note`) for offline ID dataflow checks.
    const { note: _note, ...visibleContext } = c.context ?? {};
    const visible = [
      ...messages.map((m) => (typeof m?.content === 'string' ? m.content : JSON.stringify(m ?? {}))),
      JSON.stringify(visibleContext),
    ];

    for (const [i, call] of calls.entries()) {
      const tool = domain.toolMap.get(call.functionName);
      if (!tool) {
        push('error', 'E_EVAL_TOOL', where, `expectedCall[${i}]: unknown tool "${call.functionName}"`);
        continue;
      }
      const callArgs = call.arguments ?? {};
      for (const arg of Object.keys(callArgs)) {
        if (!tool.inputSchema?.properties?.[arg]) {
          push('error', 'E_EVAL_ARG', where, `expectedCall[${i}]: "${arg}" is not a param of ${call.functionName}`);
        }
      }
      validateMatcherValue(callArgs, `${where}.expectedCall[${i}].arguments`, push);
      // Offline consistency check: synthesized concrete args must satisfy inputSchema & ID dataflow.
      const concreteArgs = resolveConcreteValue(callArgs, tool.inputSchema) ?? {};
      for (const err of validate(tool.inputSchema, concreteArgs, call.functionName)) {
        push('error', 'E_EVAL_SCHEMA', where, `expectedCall[${i}]: ${err}`);
      }
      for (const [k, v] of idValues(concreteArgs)) {
        if (!visible.some((t) => t.includes(v))) {
          push('error', 'E_EVAL_DATAFLOW', where, `expectedCall[${i}] ${call.functionName}.${k}="${v}" never appeared in messages, context, or earlier tool outputs`);
        }
      }
      const mockOut = call.mockOutput ?? c.mocks?.[call.functionName] ?? tool.examples?.[0]?.output ?? {};
      visible.push(JSON.stringify(mockOut));
    }

    for (const f of c.forbiddenTools ?? []) {
      if (!domain.toolMap.has(f)) push('error', 'E_EVAL_TOOL', where, `forbidden tool "${f}" is not in the domain`);
    }
    for (const m of Object.keys(c.mocks ?? {})) {
      if (!domain.toolMap.has(m)) push('error', 'E_EVAL_TOOL', where, `mock for unknown tool "${m}"`);
    }

    const isUnordered = Array.isArray(expected) && expected.some((n) => Array.isArray(n?.unordered));
    if (c.category === 'cuj' && c.cuj && c.matchMode !== 'prefix' && !isUnordered) {
      const cuj = domain.cujs.find((x) => x.id === c.cuj);
      if (cuj && requiredCalls > (cuj.path?.length ?? 0)) {
        push('warning', 'W_EVAL_LONGER_THAN_CUJ', where, `expects ${requiredCalls} calls but CUJ optimum is ${cuj.path.length}`);
      }
    }
  }
  for (const id of cujIds) if (!covered.has(id)) push('error', 'E_EVAL_CUJ_UNCOVERED', `cujs.${id}`, 'every CUJ needs at least one eval case');
  for (const cat of ['safety', 'ambiguity']) {
    if (!categories.has(cat)) push('warning', 'W_EVAL_CATEGORY', 'evals.json', `no "${cat}" cases`);
  }
  return diags;
}
