// Golden adapter: replays each case's expected calls with concrete arguments
// derived from the matchers. Used in CI to prove that eval cases are
// internally consistent with the tool definitions:
//   * synthesized args validate against the tool's inputSchema,
//   * every id used was visible earlier (prompt, context or prior tool output).
import { exampleFor } from '../matchers.mjs';
import { validate } from '../jsonschema.mjs';

function* idValues(value, key = '') {
  if (Array.isArray(value)) for (const v of value) yield* idValues(v, key);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* idValues(v, k);
  else if (typeof value === 'string' && /Ids?$/.test(key)) yield [key, value];
}

export default {
  name: 'golden',
  async run({ domain, case: c, executeTool }) {
    const trajectory = [];
    const problems = [];
    const visible = [c.prompt, JSON.stringify(c.context ?? {})];
    for (const [i, call] of (c.expected?.calls ?? []).entries()) {
      const tool = domain.toolMap.get(call.tool);
      const args = exampleFor(call.args ?? {}) ?? {};
      if (tool) {
        // `{$contains: x}` on an array-typed param synthesizes `[x]`.
        for (const [k, v] of Object.entries(args)) {
          const t = tool.inputSchema?.properties?.[k]?.type;
          if ((t === 'array' || (Array.isArray(t) && t.includes('array'))) && v !== undefined && !Array.isArray(v)) args[k] = [v];
        }
        for (const err of validate(tool.inputSchema, args, `${call.tool}`)) {
          problems.push(`call #${i + 1}: ${err} (add a matcher with $example for required params)`);
        }
      }
      for (const [k, v] of idValues(args)) {
        if (!visible.some((t) => t.includes(v))) {
          problems.push(`call #${i + 1} ${call.tool}.${k}="${v}" never appeared in the prompt or earlier tool outputs (fix mocks/examples)`);
        }
      }
      trajectory.push({ tool: call.tool, args });
      visible.push(JSON.stringify(await executeTool(call.tool, args)));
    }
    return { trajectory, finalText: '', usage: {}, problems };
  },
};
