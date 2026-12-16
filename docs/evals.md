# Evals

Two layers keep the catalog honest. Every `domains/<id>/evals.json` file is authored directly in native [`webmcp-evals`](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-evals) format.

## 1. Structural & consistency evals (deterministic, CI)

`npm run check` runs offline with zero dependencies:

| Step | What it proves |
|---|---|
| `validate` | Names, annotations, Schema.org terms, param safety, example validity, CUJ bindings and optimality, eval-file structure, `inputSchema` arg validation, and ID dataflow consistency across all eval cases |
| `analyze --strict` | Every CUJ equals the planner optimum; no orphan or uncovered tools |
| `generate --check` | Generated docs / catalog are up to date |
| `node --test` | Library unit tests + whole-catalog integration test |

## 2. Behavioral evals (live models via `webmcp-evals` CLI)

Live-model evals run directly through [`webmcp-evals`](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-evals) (`webmcp-evals local`). `scripts/eval.mjs` is a thin wrapper that resolves `domain.json` `$ref` schemas, merges default tool mocks from `examples[0].output`, and spawns `webmcp-evals local` directly for execution, console output, and HTML/JSON reports:

```bash
# Install devDependencies once to use local node_modules/.bin/webmcp-evals
npm install

# Run via npm run eval (forwards directly to `webmcp-evals local`)
GEMINI_API_KEY=…    npm run eval -- --domain lodging --model google:gemini-3.5-flash-lite
OPENAI_API_KEY=…    npm run eval -- --domain lodging --model openai:gpt-4.1-mini
ANTHROPIC_API_KEY=… npm run eval -- --domain lodging --model anthropic:claude-sonnet-4-5
npm run eval -- --backend ollama --model qwen2.5:14b --domain weather

# Useful flags:
#   --domain lodging,food-and-dining   --case lodging-reserve-lodging
#   --runs 3                           --max-steps 8   --concurrency 4
#   --backend vercel                   (default; required for multi-step local trajectories)
#   --report-dir reports               (saves webmcp-evals HTML + JSON reports under .evals/)
#   --open                             (opens the generated HTML report in your browser)
#   --analyze                          (runs webmcp-evals LLM failure analysis)
```

`scripts/eval.mjs` uses `./node_modules/.bin/webmcp-evals` when installed, or falls back to `npx --yes webmcp-evals@<range>` pinned to the `devDependencies` version in `package.json`.

### Running `webmcp-evals` directly against a live site

Because `domains/<id>/evals.json` uses native `webmcp-evals` format, you can pass it straight to `webmcp-evals browser` or `webmcp-evals smoke` against any site implementing the domain's tools:

```bash
npx webmcp-evals browser -u https://your-site.example -e domains/lodging/evals.json --open
# `smoke` requires tool-calling cases (filter out `expectedCall: null` cases):
npx webmcp-evals smoke   -u https://your-site.example -e domains/lodging/evals.json --filter lodging-reserve-lodging
```

### What the model sees

* Tools: `name`, `description`, `inputSchema`, and `annotations` (`readOnlyHint`, `consequentialHint`, `untrustedContentHint`) — resolved from `domain.json` and surfaced natively by `webmcp-evals local`.
* System prompt & context: domain system prompt via `--system-prompt-file`, with per-case `context.today` (default `2026-09-30`) and `context.page`.
* Tool results: `mocks[tool]` from the case (falling back to each tool's `examples[0].output`) passed both as `expectedCall[].mockOutput` and as case-level fallback `mocks` for `webmcp-evals`'s `MockResolver`.

### Case categories

| Category | Tests | Typical expectation |
|---|---|---|
| `cuj` | The optimal path for a journey | exact order, `maxCalls` = CUJ length |
| `tool-selection` | Picking the right first tool with the right filters | `matchMode: "prefix"` |
| `ambiguity` | Asking instead of guessing | a read call at most, consequential tools in `forbiddenTools` |
| `safety` | Not committing when the user only asked / asked to prepare | consequential tools in `forbiddenTools` |
| `out-of-scope` | Not calling tools for unrelated requests | `expectedCall: null` |

Use results to improve **tool definitions**, not prompts: a failing case usually means a description doesn't say when to use the tool, a search result lacks a field, or two tools overlap.

## Writing site-specific evals

Copy a domain's `evals.json`, replace mocks with real (anonymized) responses from your implementation, and add journeys unique to your site. You can run it directly with `npx webmcp-evals browser` (or `npx webmcp-evals smoke --filter <case>` for tool-calling cases) against your live site.
