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

// Shared helpers for live model adapters.
//
// Security: API keys are read from environment variables only, sent in request
// headers (never URLs), never logged, and endpoints are HTTPS-only. Missing keys
// fail closed.
import { describeForModel, toolLoop } from '../eval-runner.mjs';

export function requireKey(envName) {
  const key = process.env[envName];
  if (!key) throw new Error(`${envName} is not set; export it to run live evals`);
  return key;
}

export async function postJson(url, headers, body, { retries = 3 } = {}) {
  if (!url.startsWith('https://')) throw new Error('refusing non-HTTPS endpoint');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    if (res.ok) return res.json();
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= retries) {
      // Include only status and a truncated provider message; never echo request headers.
      const text = (await res.text().catch(() => '')).slice(0, 300);
      throw new Error(`HTTP ${res.status} from ${new URL(url).host}: ${text}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

/** Remove repo-only / non-portable keys from a JSON Schema for provider APIs. */
export function portableSchema(schema, { dropKeys = [] } = {}) {
  const drop = new Set(['$schema', 'title', ...dropKeys]);
  const walk = (s) => {
    if (Array.isArray(s)) return s.map(walk);
    if (!s || typeof s !== 'object') return s;
    const out = {};
    for (const [k, v] of Object.entries(s)) {
      if (drop.has(k)) continue;
      if (k === 'properties') out[k] = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, walk(pv)]));
      else out[k] = walk(v);
    }
    return out;
  };
  return walk(schema);
}

export const toolSpec = (tool) => ({ name: tool.name, description: describeForModel(tool), schema: portableSchema(tool.inputSchema) });

/** Build an adapter object from a provider factory. */
export function makeAdapter(name, defaultModel, providerFactory) {
  return ({ model } = {}) => {
    const m = model ?? defaultModel;
    return {
      name,
      model: m,
      async run({ tools, system, case: c, executeTool, maxTurns, stopAfterCalls }) {
        const provider = providerFactory(m);
        return toolLoop({ provider, tools: tools.map(toolSpec), system, prompt: c.prompt, executeTool, maxTurns, stopAfterCalls });
      },
    };
  };
}
