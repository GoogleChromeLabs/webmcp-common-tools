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
