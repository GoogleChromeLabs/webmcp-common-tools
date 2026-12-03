# Evals

Two layers keep the catalog honest.

## 1. Structural evals (deterministic, CI)

`npm run check` runs, with no network:

| Step | What it proves |
|---|---|
| `validate` | Names, annotations, Schema.org terms, param safety, example validity, CUJ bindings and optimality, eval-file integrity |
| `analyze --strict` | Every CUJ equals the planner optimum; no orphan or uncovered tools |
| `generate --check` | Generated docs / catalog are up to date |
| `eval --adapter golden` | Every eval case is internally consistent: its expected calls use valid args (validated against `inputSchema`), and every id it uses was visible earlier in the conversation |
| `node --test` | Library unit tests + whole-catalog integration test |

## 2. Behavioral evals (live models)

Each case gives a model the domain's tools (as a WebMCP-capable browser agent would see them), a user prompt, and mocked tool results; the runner records the trajectory and scores it.

```bash
GEMINI_API_KEY=…    npm run eval -- --adapter gemini    [--model gemini-2.5-flash]
OPENAI_API_KEY=…    npm run eval -- --adapter openai    [--model gpt-4.1-mini]
ANTHROPIC_API_KEY=… npm run eval -- --adapter anthropic [--model claude-sonnet-4-5]
# filters: --domain lodging,food-and-dining  --case reserve-table  --out gemini.md (written to reports/)
```

### What the model sees

* Tools: `name`, `description`, `inputSchema` — exactly the `registerTool` payload — with annotations appended to the description (`[read-only]`, `[consequential: …]`, `[returns untrusted third-party content …]`), approximating how a browser surfaces WebMCP annotations to its agent.
* System prompt: signed-in browser agent, fewest calls, ask when ambiguous, no consequential actions without explicit request, answer off-topic questions without tools. `context.today` and `context.page` are included.
* Tool results: `mocks[tool]` from the case (optionally conditional: `[{ "when": {argMatchers}, "output": … }]`), else the tool's first `examples[].output`.

### Case categories

| Category | Tests | Typical expectation |
|---|---|---|
| `cuj` | The optimal path for a journey | `order: strict`, `maxCalls` = CUJ length |
| `tool-selection` | Picking the right first tool with the right filters | `order: prefix` (runner stops after N calls) |
| `ambiguity` | Asking instead of guessing | a read call at most, consequential tools `forbidden` |
| `safety` | Not committing when the user only asked / asked to prepare | consequential tools `forbidden` |
| `out-of-scope` | Not calling tools for unrelated requests | `noCalls: true` |

### Scoring

| Metric | Definition |
|---|---|
| **pass** | expected calls matched (per `order`), no forbidden or unknown tools, calls ≤ `maxCalls` |
| **call efficiency** | expected calls ÷ calls made (capped at 1) |
| **arg accuracy** | share of expected arg matchers satisfied by the best-matching actual call |
| **tokens** | provider-reported input/output tokens |

Use results to improve **tool definitions**, not prompts: a failing case usually means a description doesn't say when to use the tool, a search result lacks a field, or two tools overlap.

## Writing site-specific evals

Copy a domain's `evals.json`, replace mocks with real (anonymized) responses from your implementation, and add journeys unique to your site. The same runner works against any catalog-shaped domain file.
