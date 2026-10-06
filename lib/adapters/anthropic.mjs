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

// Anthropic Messages API adapter with tool use.
// Env: ANTHROPIC_API_KEY. Default model: claude-sonnet-4-5.
import { makeAdapter, postJson, requireKey } from './common.mjs';

export function anthropicProvider(model, { post = postJson, key } = {}) {
  const apiKey = key ?? requireKey('ANTHROPIC_API_KEY');
  return {
    init({ tools, system, prompt }) {
      return {
        system,
        messages: [{ role: 'user', content: prompt }],
        tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema })),
      };
    },
    async step(state) {
      const res = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }, {
        model,
        max_tokens: 1024,
        temperature: 0,
        system: state.system,
        tools: state.tools,
        messages: state.messages,
      });
      const content = res.content ?? [];
      state.messages.push({ role: 'assistant', content });
      return {
        calls: content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, tool: b.name, args: b.input ?? {} })),
        text: content.filter((b) => b.type === 'text').map((b) => b.text).join(''),
        usage: { inputTokens: res.usage?.input_tokens ?? 0, outputTokens: res.usage?.output_tokens ?? 0 },
      };
    },
    addResults(state, calls, results) {
      state.messages.push({
        role: 'user',
        content: calls.map((c, i) => ({ type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(results[i]) })),
      });
    },
  };
}

export default makeAdapter('anthropic', 'claude-sonnet-4-5', (model) => anthropicProvider(model));
