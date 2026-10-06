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

// Deterministic token estimation. We intentionally avoid model-specific
// tokenizers so metrics are stable across machines and CI runs; ~4 chars/token
// is a reasonable approximation for JSON-heavy English text across major models.
import { REGISTER_TOOL_KEYS } from './vocab.mjs';

export const estimateTokens = (text) => Math.ceil(String(text).length / 4);

/** The exact object a site would pass to document.modelContext.registerTool() (minus execute). */
export function registerPayload(tool) {
  const out = {};
  for (const k of REGISTER_TOOL_KEYS) if (tool[k] !== undefined) out[k] = tool[k];
  return out;
}

export const toolTokens = (tool) => estimateTokens(JSON.stringify(registerPayload(tool)));
