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

// Browser runtime helper: register catalog tools with WebMCP.
//
//   import catalog from 'webmcp-common-tools/catalog.json' with { type: 'json' };
//   import { registerDomainTools } from 'webmcp-common-tools/runtime';
//
//   const controller = new AbortController();
//   await registerDomainTools(document.modelContext, catalog, 'lodging', {
//     search_lodging: async ({ location, maxPrice }, { signal }) => api.search(location, { maxPrice, signal }),
//     reserve_lodging: async ({ offerId, specialRequests }) => api.reserve(offerId, { specialRequests }),
//   }, { signal: controller.signal });
//   // controller.abort() unregisters all of them.
//
// Only tools you pass an implementation for are registered. Inputs are
// validated against the tool's inputSchema before your code runs, and thrown
// errors are converted to the catalog's standard error envelope without
// leaking stack traces to the agent.
import { validate } from '../lib/jsonschema.mjs';

const REGISTER_KEYS = ['name', 'title', 'description', 'inputSchema', 'annotations'];

/** Build the standard error envelope (common#/entities/ToolError). */
export function toolError(code, message, { retryable = false, field } = {}) {
  const error = { code, message, retryable };
  if (field) error.field = field;
  return { error };
}

/** Error subclass implementations can throw to control the envelope. */
export class ToolError extends Error {
  constructor(code, message, { retryable = false, field } = {}) {
    super(message);
    this.code = code;
    this.retryable = retryable;
    this.field = field;
  }
}

/** Look up a tool definition in the catalog. */
export function getToolDefinition(catalog, domainId, name) {
  const domain = catalog.domains.find((d) => d.id === domainId);
  return domain?.tools.find((t) => t.name === name) ?? null;
}

/** Project a catalog tool onto the object accepted by registerTool (minus execute). */
export function toRegisterToolInit(tool) {
  const init = {};
  for (const k of REGISTER_KEYS) if (tool[k] !== undefined) init[k] = structuredClone(tool[k]);
  return init;
}

/**
 * Register implemented tools for a domain.
 * @param {{ registerTool: Function }} modelContext  document.modelContext (or a compatible object)
 * @param {{ domains: any[] }} catalog               dist/catalog.json
 * @param {string} domainId
 * @param {Record<string, (input: any, options: { signal?: AbortSignal }) => Promise<any>>} implementations
 * @param {{ signal?: AbortSignal, overrides?: Record<string, { description?: string, title?: string }>, validateInput?: boolean, onError?: (err: unknown, toolName: string) => void }} [options]
 * @returns {Promise<string[]>} registered tool names
 */
export async function registerDomainTools(modelContext, catalog, domainId, implementations, options = {}) {
  if (!modelContext || typeof modelContext.registerTool !== 'function') {
    throw new TypeError('WebMCP is not available: pass document.modelContext');
  }
  const domain = catalog.domains.find((d) => d.id === domainId);
  if (!domain) throw new Error(`Unknown domain "${domainId}"`);
  const known = new Set(domain.tools.map((t) => t.name));
  const unknown = Object.keys(implementations).filter((k) => !known.has(k));
  if (unknown.length) throw new Error(`No catalog tool named ${unknown.join(', ')} in "${domainId}"`);

  const { signal, overrides = {}, validateInput = true, onError } = options;
  const registered = [];
  for (const tool of domain.tools) {
    const impl = implementations[tool.name];
    if (typeof impl !== 'function') continue;
    const init = { ...toRegisterToolInit(tool), ...(overrides[tool.name] ?? {}) };
    init.execute = async (input, execOptions = {}) => {
      if (validateInput) {
        const errors = validate(tool.inputSchema, input ?? {}, 'input');
        if (errors.length) return toolError('INVALID_ARGUMENT', errors.slice(0, 3).join('; '), { retryable: true });
      }
      try {
        return await impl(input ?? {}, execOptions);
      } catch (err) {
        if (err instanceof ToolError) return toolError(err.code, err.message, { retryable: err.retryable, field: err.field });
        if (err?.name === 'AbortError') throw err;
        onError?.(err, tool.name);
        // Generic message: do not leak internals (stack traces, backend URLs) to agents.
        return toolError('INTERNAL', 'The site could not complete this action.', { retryable: true });
      }
    };
    await modelContext.registerTool(init, signal ? { signal } : undefined);
    registered.push(tool.name);
  }
  return registered;
}
