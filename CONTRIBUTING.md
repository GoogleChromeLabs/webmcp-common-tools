# Contributing

Thanks for helping make agent tool-calling on the web more consistent.

## Ways to contribute

* **Improve a domain.** Better descriptions, missing optional params, a faster CUJ path, more realistic eval cases.
* **Add a CUJ.** Show that it's common across at least two exemplar sites (see `research/top-origins.json`).
* **Add a domain.** Open an issue first with 3+ exemplar origins, the top CUJs and the Schema.org types involved.
* **Report live-eval results.** Run a model adapter and share the `reports/*.md` output, especially failures.

## Workflow

1. Read [docs/authoring.md](docs/authoring.md), [docs/naming.md](docs/naming.md) and [docs/design-principles.md](docs/design-principles.md).
2. Edit `domains/<id>/domain.json` and `domains/<id>/evals.json`. Never edit generated files: `domains/*/README.md`, `dist/`, `docs/catalog.md`, `skills/webmcp-tools/references/`, or the root README table.
3. Run:

   ```bash
   npm run validate -- --domain <id>
   npm run eval -- --adapter golden --domain <id>
   npm run generate
   npm run check
   ```

4. In the PR description, explain naming decisions (with Schema.org links) and any CUJ whose call count changed.

## Review criteria

* Names follow the verb list and Schema.org nouns, and ids are spelled identically across tools.
* Every CUJ is optimal (`npm run analyze -- --strict`), and every tool is used by a CUJ.
* All three annotations are set deliberately. Consequential and untrusted-content hints are never weakened.
* No credentials, full card or account numbers, government ids or OTPs as params. Identifiers are masked in outputs.
* The tool list stays lean (≤ 12 tools, ~3.5k tokens). A new tool must buy fewer calls or clearer routing.

## Changing shared code or vocabulary

Changes to `lib/vocab.mjs` (verbs, budgets), lint rules or the file formats affect every domain. Open an issue first. Include the new rule's rationale and run `npm run check` across the whole catalog.

## Refreshing research

`npm run refresh:origins -- path/to/tranco.csv [--top 200]` lists high-traffic origins that aren't classified yet. Classify the relevant ones in `research/top-origins.json`.

## Code of conduct

Be kind and constructive, and assume good intent.
