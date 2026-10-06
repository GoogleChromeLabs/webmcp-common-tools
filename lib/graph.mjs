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

// The tool graph and CUJ planner.
//
// Model
// -----
// * Nodes are tools.
// * A *fact* is either an entity id (`productId`) or a state token (`cart:nonEmpty`).
// * A tool REQUIRES the `...Id` params listed in inputSchema.required, plus its
//   declared `preconditions`.
// * A tool PROVIDES every `...Id` property reachable in its outputSchema, plus its
//   declared `effects`.
// * An edge A -> B exists when A provides a fact B requires.
// * A CUJ starts with the facts the user supplies (`userProvides`, `initialState`)
//   and ends when its goal tool is callable and called. The minimal CUJ is the
//   shortest sequence of calls (BFS over fact-sets). Every declared CUJ `path`
//   must be valid and exactly as short as the planner optimum.
import { validate } from './jsonschema.mjs';
import { estimateTokens, registerPayload } from './tokens.mjs';
import { BUDGETS } from './vocab.mjs';

const isIdName = (name) => /^[a-z][a-zA-Z0-9]*Ids?$/.test(name);

// Role prefixes that don't change the entity an id refers to.
const ROLE_PREFIX = /^(from|to|source|destination|origin|target|sender|recipient|parent|original|new)(?=[A-Z])/;

/**
 * Canonical fact name for an id param/property: strips role prefixes and
 * pluralization so `toAccountId`, `fromAccountId` and `accountIds` all map to
 * `accountId`. Non-id names are returned unchanged.
 */
export function canonicalFact(name) {
  if (!isIdName(name)) return name;
  let base = name.replace(/Ids$/, 'Id');
  if (ROLE_PREFIX.test(base)) {
    const stripped = base.replace(ROLE_PREFIX, '');
    if (stripped.length > 2) base = stripped[0].toLowerCase() + stripped.slice(1); // keep `parentId` as is
  }
  return base;
}

/** Collect canonical `...Id` fact names reachable in a (dereferenced) schema. */
export function collectIdProps(schema, out = new Set(), depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 12) return out;
  for (const [k, v] of Object.entries(schema.properties ?? {})) {
    if (isIdName(k)) out.add(canonicalFact(k));
    collectIdProps(v, out, depth + 1);
  }
  if (schema.items) collectIdProps(schema.items, out, depth + 1);
  for (const key of ['anyOf', 'oneOf', 'allOf']) for (const s of schema[key] ?? []) collectIdProps(s, out, depth + 1);
  return out;
}

const isStepBinding = (v) => typeof v === 'string' && v.startsWith('$steps.');
const containsStepBinding = (v) =>
  isStepBinding(v) || (Array.isArray(v) ? v.some(containsStepBinding) : v && typeof v === 'object' ? Object.values(v).some(containsStepBinding) : false);

/**
 * Id facts a CUJ *uses* for a tool beyond its required params: optional id
 * params that the CUJ path binds from an earlier step's output. This lets
 * "list conversations → send_message(conversationId)" count as a real 2-step
 * dependency even though send_message also accepts a personId instead.
 * @returns {Map<string, Set<string>>} tool name -> extra required facts
 */
export function cujInducedRequirements(cuj) {
  const extra = new Map();
  for (const step of cuj.path ?? []) {
    for (const [name, v] of Object.entries(step.args ?? {})) {
      if (!isIdName(name) || !containsStepBinding(v)) continue;
      if (!extra.has(step.tool)) extra.set(step.tool, new Set());
      extra.get(step.tool).add(canonicalFact(name));
    }
  }
  return extra;
}

/** @returns {{ requires: Set<string>, provides: Set<string> }} */
export function toolFacts(tool, extraRequires) {
  const requires = new Set([
    ...(tool.inputSchema?.required ?? []).filter(isIdName).map(canonicalFact),
    ...(tool.preconditions ?? []),
    ...(extraRequires ?? []),
  ]);
  const provides = new Set([...collectIdProps(tool.outputSchema), ...(tool.effects ?? [])]);
  return { requires, provides };
}

/** Resolve a dotted path (e.g. `items.0.productId`) against a schema. */
export function resolveSchemaPath(schema, segments) {
  let cur = schema;
  for (const seg of segments) {
    if (!cur) return null;
    if (cur.anyOf || cur.oneOf) {
      const hit = (cur.anyOf ?? cur.oneOf).map((s) => resolveSchemaPath(s, [seg])).find(Boolean);
      cur = hit ?? null;
      continue;
    }
    if (/^(\d+|\*)$/.test(seg)) {
      cur = cur.items ?? null;
    } else {
      cur = cur.properties?.[seg] ?? null;
    }
  }
  return cur;
}

/** Build graph edges for visualization and orphan detection. */
export function buildGraph(domain) {
  const facts = new Map(domain.tools.map((t) => [t.name, toolFacts(t)]));
  const edges = [];
  for (const a of domain.tools) {
    for (const b of domain.tools) {
      if (a === b) continue;
      for (const f of facts.get(a.name).provides) {
        if (facts.get(b.name).requires.has(f)) edges.push({ from: a.name, to: b.name, fact: f });
      }
    }
  }
  return { nodes: domain.tools.map((t) => t.name), edges, facts };
}

function initialFacts(cuj) {
  return new Set([...(cuj.userProvides ?? []).map(canonicalFact), ...(cuj.initialState ?? [])]);
}

function goalToolName(cuj) {
  return cuj.goal?.tool ?? cuj.path?.at(-1)?.tool;
}

/**
 * Breadth-first search for the minimum number of calls that ends with the goal tool.
 * @returns {{ length: number, plan: string[] } | null}
 */
export function planMinimal(domain, cuj, maxDepth = 8) {
  const goal = domain.toolMap.get(goalToolName(cuj));
  if (!goal) return null;
  const induced = cujInducedRequirements(cuj);
  const facts = new Map(domain.tools.map((t) => [t.name, toolFacts(t, induced.get(t.name))]));
  const goalReq = facts.get(goal.name).requires;
  const start = initialFacts(cuj);
  const key = (s) => [...s].sort().join('|');
  const queue = [{ state: start, plan: [] }];
  const seen = new Set([key(start)]);
  while (queue.length) {
    const { state, plan } = queue.shift();
    if ([...goalReq].every((f) => state.has(f))) return { length: plan.length + 1, plan: [...plan, goal.name] };
    if (plan.length >= maxDepth) continue;
    for (const t of domain.tools) {
      if (t.name === goal.name) continue;
      const { requires, provides } = facts.get(t.name);
      if (![...requires].every((f) => state.has(f))) continue;
      if ([...provides].every((f) => state.has(f))) continue; // no progress
      const next = new Set([...state, ...provides]);
      const k = key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ state: next, plan: [...plan, t.name] });
    }
  }
  return null;
}

/**
 * Validate a CUJ's declared path: tools exist, args are known, required args are
 * bound, bindings resolve, preconditions hold, and length equals the optimum.
 */
export function validateCuj(domain, cuj) {
  const diags = [];
  const where = `cujs.${cuj.id}`;
  const push = (level, code, message) => diags.push({ level, code, domain: domain.id, where, message });
  const path = cuj.path ?? [];
  if (!path.length) {
    push('error', 'E_CUJ_EMPTY', 'CUJ has no path');
    return { diags, optimal: null };
  }
  const user = new Set(cuj.userProvides ?? []);
  const facts = initialFacts(cuj);

  path.forEach((step, i) => {
    const tool = domain.toolMap.get(step.tool);
    if (!tool) {
      push('error', 'E_CUJ_UNKNOWN_TOOL', `step ${i}: tool "${step.tool}" is not in this domain`);
      return;
    }
    const props = tool.inputSchema?.properties ?? {};
    const args = step.args ?? {};
    for (const req of tool.inputSchema?.required ?? []) {
      if (!(req in args)) push('error', 'E_CUJ_MISSING_ARG', `step ${i} (${tool.name}): required arg "${req}" is not bound`);
    }
    for (const [name, binding] of Object.entries(args)) {
      if (!props[name]) {
        push('error', 'E_CUJ_UNKNOWN_ARG', `step ${i} (${tool.name}): unknown arg "${name}"`);
        continue;
      }
      // Walk the value; every "$user.*" / "$steps.*" string anywhere is a binding.
      let literalId = false;
      const checkBinding = (binding, at) => {
        if (binding.startsWith('$user.')) {
          const k = binding.slice(6);
          if (!user.has(k)) push('error', 'E_CUJ_BAD_BINDING', `step ${i} (${tool.name}).${at}: "${binding}" is not listed in userProvides`);
          return;
        }
        const [, n, ...segs] = binding.split('.');
        const idx = Number(n);
        if (!Number.isInteger(idx) || idx >= i || idx < 0) {
          push('error', 'E_CUJ_BAD_BINDING', `step ${i} (${tool.name}).${at}: "${binding}" must reference an earlier step`);
          return;
        }
        const src = domain.toolMap.get(path[idx].tool);
        if (src && !resolveSchemaPath(src.outputSchema, segs)) {
          push('error', 'E_CUJ_BAD_BINDING', `step ${i} (${tool.name}).${at}: "${binding}" does not resolve in ${src.name}'s outputSchema`);
        }
      };
      const isBinding = (v) => typeof v === 'string' && /^\$(user|steps)\./.test(v);
      const walk = (v, at, key) => {
        if (isBinding(v)) {
          checkBinding(v, at);
          return undefined; // placeholder: skip schema validation for bound values
        }
        if (Array.isArray(v)) {
          const out = v.map((x, j) => walk(x, `${at}[${j}]`, key));
          return out.some((x) => x === undefined) ? undefined : out; // any bound element => treat array as bound
        }
        if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, `${at}.${k}`, k)]).filter(([, x]) => x !== undefined));
        if (isIdName(key ?? '')) literalId = true;
        return v;
      };
      const literal = walk(binding, name, name);
      if (literal !== undefined && !isBinding(binding)) {
        const relaxed = JSON.parse(JSON.stringify(props[name]), (k, v) => (k === 'required' ? undefined : v));
        const errs = validate(relaxed, literal, `${tool.name}.${name}`);
        if (errs.length) push('error', 'E_CUJ_BAD_LITERAL', `step ${i}: ${errs.join('; ')}`);
      }
      if (literalId) push('warning', 'W_CUJ_LITERAL_ID', `step ${i} (${tool.name}).${name}: ids should be bound from $user or $steps, not literals`);
    }
    const { requires, provides } = toolFacts(tool);
    for (const f of requires) {
      if (!facts.has(f)) push('error', 'E_CUJ_PRECONDITION', `step ${i} (${tool.name}): requires "${f}" which no earlier step provides (add it to userProvides/initialState or add a producing step)`);
    }
    for (const f of provides) facts.add(f);
  });

  const goal = goalToolName(cuj);
  if (cuj.goal?.tool && path.at(-1).tool !== cuj.goal.tool) {
    push('error', 'E_CUJ_GOAL', `path must end with goal tool "${cuj.goal.tool}"`);
  }

  const optimal = planMinimal(domain, cuj);
  if (!optimal) {
    push('error', 'E_CUJ_UNREACHABLE', `planner cannot reach goal "${goal}" from userProvides/initialState`);
  } else if (path.length > optimal.length) {
    push('error', 'E_CUJ_SUBOPTIMAL', `declared path has ${path.length} calls; optimal is ${optimal.length}: ${optimal.plan.join(' -> ')}. Remove redundant steps or make search results return what the next step needs.`);
  } else if (path.length < optimal.length) {
    push('warning', 'W_CUJ_PLANNER_MISMATCH', `declared path (${path.length}) is shorter than planner optimum (${optimal.length}); check preconditions/effects`);
  }
  if (cuj.prevalence === 'high' && path.length > BUDGETS.highPrevalenceMaxCalls) {
    push('warning', 'W_CUJ_LONG', `high-prevalence CUJ takes ${path.length} calls (budget ${BUDGETS.highPrevalenceMaxCalls})`);
  }
  return { diags, optimal };
}

/** Estimated tokens to complete a CUJ: tool list once + example I/O per step. */
export function estimateCujTokens(domain, cuj, toolListTokens) {
  let total = toolListTokens;
  for (const step of cuj.path ?? []) {
    const tool = domain.toolMap.get(step.tool);
    const ex = tool?.examples?.[0];
    total += estimateTokens(JSON.stringify({ name: step.tool, arguments: ex?.input ?? step.args ?? {} }));
    total += estimateTokens(JSON.stringify(ex?.output ?? {}));
  }
  return total;
}

/** Domain-level graph metrics used by analyze + generated docs. */
export function domainMetrics(domain) {
  const graph = buildGraph(domain);
  const toolListTokens = estimateTokens(JSON.stringify(domain.tools.map(registerPayload)));
  const cujs = domain.cujs.map((cuj) => {
    const optimal = planMinimal(domain, cuj);
    return {
      id: cuj.id,
      title: cuj.title,
      prevalence: cuj.prevalence,
      calls: cuj.path?.length ?? 0,
      optimal: optimal?.length ?? null,
      path: (cuj.path ?? []).map((s) => s.tool),
      estTokens: estimateCujTokens(domain, cuj, toolListTokens),
    };
  });
  const used = new Set(cujs.flatMap((c) => c.path));
  const provided = new Set(domain.tools.flatMap((t) => [...graph.facts.get(t.name).provides]));
  const userFacts = new Set(domain.cujs.flatMap((c) => [...(c.userProvides ?? []).map(canonicalFact), ...(c.initialState ?? [])]));
  const orphans = domain.tools
    .filter((t) => [...graph.facts.get(t.name).requires].some((f) => !provided.has(f) && !userFacts.has(f)))
    .map((t) => t.name);
  const uncovered = domain.tools.filter((t) => !t.imported && !used.has(t.name)).map((t) => t.name);
  const callCounts = cujs.map((c) => c.calls);
  return {
    domain: domain.id,
    tools: domain.tools.length,
    nativeTools: domain.tools.filter((t) => !t.imported).length,
    toolListTokens,
    cujCount: cujs.length,
    avgCalls: callCounts.length ? +(callCounts.reduce((a, b) => a + b, 0) / callCounts.length).toFixed(2) : 0,
    maxCalls: callCounts.length ? Math.max(...callCounts) : 0,
    pctWithin3: callCounts.length ? Math.round((100 * callCounts.filter((c) => c <= 3).length) / callCounts.length) : 0,
    edges: graph.edges.length,
    orphans,
    uncovered,
    cujs,
  };
}
