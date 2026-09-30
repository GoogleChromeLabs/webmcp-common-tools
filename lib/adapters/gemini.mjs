// Gemini API adapter (generateContent with function calling).
// Env: GEMINI_API_KEY. Default model: gemini-2.5-flash.
import { makeAdapter, postJson, requireKey } from './common.mjs';

export function geminiProvider(model, { post = postJson, key } = {}) {
  const apiKey = key ?? requireKey('GEMINI_API_KEY');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return {
    init({ tools, system, prompt }) {
      return {
        system,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        functionDeclarations: tools.map((t) => {
          const hasParams = Object.keys(t.schema?.properties ?? {}).length > 0;
          return hasParams ? { name: t.name, description: t.description, parametersJsonSchema: t.schema } : { name: t.name, description: t.description };
        }),
      };
    },
    async step(state) {
      const body = {
        systemInstruction: { parts: [{ text: state.system }] },
        contents: state.contents,
        tools: [{ functionDeclarations: state.functionDeclarations }],
        generationConfig: { temperature: 0 },
      };
      const res = await post(url, { 'x-goog-api-key': apiKey }, body);
      const content = res.candidates?.[0]?.content ?? { role: 'model', parts: [] };
      state.contents.push({ role: 'model', parts: content.parts ?? [] });
      const parts = content.parts ?? [];
      return {
        calls: parts.filter((p) => p.functionCall).map((p) => ({ tool: p.functionCall.name, args: p.functionCall.args ?? {} })),
        text: parts.filter((p) => p.text).map((p) => p.text).join(''),
        usage: { inputTokens: res.usageMetadata?.promptTokenCount ?? 0, outputTokens: res.usageMetadata?.candidatesTokenCount ?? 0 },
      };
    },
    addResults(state, calls, results) {
      state.contents.push({
        role: 'user',
        parts: calls.map((c, i) => ({ functionResponse: { name: c.tool, response: { result: results[i] } } })),
      });
    },
  };
}

export default makeAdapter('gemini', 'gemini-2.5-flash', (model) => geminiProvider(model));
