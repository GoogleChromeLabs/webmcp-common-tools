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

// OpenAI Chat Completions adapter with tool calling.
// Env: OPENAI_API_KEY. Default model: gpt-4.1-mini.
import { makeAdapter, postJson, requireKey } from './common.mjs';

export function openaiProvider(model, { post = postJson, key } = {}) {
  const apiKey = key ?? requireKey('OPENAI_API_KEY');
  return {
    init({ tools, system, prompt }) {
      return {
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
        tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })),
      };
    },
    async step(state) {
      const res = await post('https://api.openai.com/v1/chat/completions', { authorization: `Bearer ${apiKey}` }, {
        model,
        messages: state.messages,
        tools: state.tools,
        temperature: 0,
      });
      const msg = res.choices?.[0]?.message ?? { role: 'assistant', content: '' };
      state.messages.push(msg);
      const toolCalls = msg.tool_calls ?? [];
      return {
        calls: toolCalls.map((tc) => {
          let args = {};
          try {
            args = JSON.parse(tc.function?.arguments || '{}');
          } catch {
            args = { __unparseable: tc.function?.arguments };
          }
          return { id: tc.id, tool: tc.function?.name, args };
        }),
        text: msg.content ?? '',
        usage: { inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
      };
    },
    addResults(state, calls, results) {
      calls.forEach((c, i) => state.messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(results[i]) }));
    },
  };
}

export default makeAdapter('openai', 'gpt-4.1-mini', (model) => openaiProvider(model));
