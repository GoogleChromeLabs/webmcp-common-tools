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
