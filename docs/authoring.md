# Authoring a domain

Each domain lives in `domains/<id>/` with two hand-written files:

* `domain.json` — tools, shared entities, CUJs.
* `evals.json` — behavioral eval cases.

`README.md` in the same folder is **generated** (`npm run generate`); never edit it by hand.

Use [`domains/lodging`](../domains/lodging/domain.json) and [`domains/common`](../domains/common/domain.json) as the reference implementations. Read [naming.md](naming.md), [design-principles.md](design-principles.md) and [graph-model.md](graph-model.md) first.

## `domain.json`

```jsonc
{
  "$schema": "../../schema/domain.schema.json",
  "id": "lodging",                       // == directory name, kebab-case
  "name": "Lodging",
  "summary": "1–3 sentences: scope + the key fast-path design choice.",
  "exampleOrigins": ["booking.com", "airbnb.com"],   // from research/top-origins.json
  "schemaOrgTypes": ["LodgingBusiness", "Accommodation", "LodgingReservation", "Offer"],
  "vocabularyExtensions": [ { "term": "Cart", "kind": "type", "rationale": "why no Schema.org type fits" } ],
  "entities": { "LodgingSummary": { /* JSON Schema */ } },  // reusable output shapes
  "tools": [ /* native tool objects */, { "$ref": "common#cancel_reservation" } ],
  "cujs": [ /* ... */ ]
}
```

### Tool object

| Key | Required | Notes |
|---|---|---|
| `name` | ✓ | `verb_noun`, verb from `lib/vocab.mjs` |
| `title` | ✓ | Human label for browser UI |
| `description` | ✓ | 20–500 chars (aim ≤ 400). Say *when* to use it and what the result enables next. |
| `schemaOrg` | ✓ | `{ "action": "<Schema.org Action or null>", "object": "<Schema.org type or extension>" }` |
| `nounRationale` | – | Required only if the name's noun doesn't reflect `schemaOrg.object` (lint `W_NOUN_OBJECT`). |
| `annotations` | ✓ | All three of `readOnlyHint`, `untrustedContentHint`, `consequentialHint` as explicit booleans. |
| `requiresAuth` | – | `true` when the user must be signed in. |
| `preconditions` / `effects` | – | State tokens `entity:state` (e.g. `cart:nonEmpty`) for dependencies that aren't ids. |
| `inputSchema` | ✓ | JSON Schema `type: object`. Mark truly required params in `required`. |
| `outputSchema` | ✓ | JSON Schema of the success result (not passed to `registerTool`; documents the return object). |
| `examples` | ✓ | ≥ 1 `{ input, output }`; both must validate. Used in docs and as eval mocks. |

Schema refs: `{ "$ref": "#/entities/Name" }` or `{ "$ref": "common#/entities/PriceSpecification" }`.
Tool refs: `{ "$ref": "common#list_reservations" }` (optionally override `title` / `description`). Only reference `common` tools.

### CUJ object

```jsonc
{
  "id": "reserve-stay",                  // kebab-case
  "title": "Find and reserve a place to stay",
  "description": "optional: why this path is minimal",
  "prevalence": "high",                  // high | medium | low
  "userProvides": ["location", "checkinTime", "checkoutTime", "numAdults"],  // what the user's request supplies
  "initialState": [],                    // optional state tokens already true
  "goal": { "tool": "reserve_lodging" }, // optional; defaults to the last step
  "path": [
    { "tool": "search_lodging", "args": { "location": "$user.location", "checkinTime": "$user.checkinTime" } },
    { "tool": "reserve_lodging", "args": { "offerId": "$steps.0.items.0.offers.0.offerId" } }
  ]
}
```

* Every **required** param of every step must be bound.
* Bindings: `"$user.<name>"` (name must be in `userProvides`), `"$steps.<n>.<path>"` (must resolve in step *n*'s `outputSchema`; array indexes are numbers), or a literal that validates against the param schema. Bindings may be nested in objects/arrays.
* Ids (`...Id`) should never be literals — bind them.
* The **planner** (see graph-model.md) computes the minimum number of calls. `npm run validate` fails if the declared path is longer (`E_CUJ_SUBOPTIMAL`). If it fails, the fix is usually to make an earlier tool return what the next one needs.
* Every native tool should appear in at least one CUJ (`uncovered` in `npm run analyze`).

## `evals.json`

Each domain's `evals.json` is an array of native [`webmcp-evals`](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-evals) test cases with catalog metadata (`category`, `cuj`):

```jsonc
[
  {
    "name": "lodging-reserve-stay-001",
    "category": "cuj",                  // cuj | tool-selection | ambiguity | safety | out-of-scope
    "cuj": "reserve-stay",              // required for category "cuj"
    "context": {
      "today": "2026-09-30",
      "page": { "url": "https://example.com/stays/lisbon", "title": "Lisbon Stays" },
      "note": "for humans only"
    },
    "messages": [
      {
        "role": "user",
        "type": "message",
        "content": "Book me a hotel in Lisbon Oct 12–15 for two adults, under €200/night, free cancellation."
      }
    ],
    "expectedCall": [                   // null for no-tool cases; or [{ unordered: [...] }]
      {
        "functionName": "search_lodging",
        "arguments": {
          "location": { "$pattern": "(?iu)lisbon" },
          "checkinTime": "2026-10-12"
        }
      }
    ],
    "matchMode": "exact",               // exact (default) | prefix
    "maxCalls": 2,                      // optional total call budget
    "forbiddenTools": ["cancel_reservation"],
    "mocks": { "search_lodging": { /* optional; defaults to tool.examples[0].output */ } }
  }
]
```

Only `context.today` (default `2026-09-30`) and `context.page` are shown to live models; `context.note` is for human readers. Write relative dates in prompts ("next Friday") against `today`.

Matchers follow `webmcp-evals`: plain values, partial objects, `$eq`, `$pattern` (with inline flags such as `(?iu)`), `$contains` (substrings and arrays), `$oneOf`, `$gt`, `$gte`, `$lt`, `$lte`, `$exists`, `$type`, `$any`, and `$not`. Include `"arguments": {}` on zero-arg calls so every tool-calling case also works with `webmcp-evals smoke --filter <pattern>`.

`npm run validate` checks offline that:

1. synthesized arguments for every expected call satisfy `inputSchema`;
2. every `...Id` value used appears in `messages`, `context`, or an earlier call's mock/example output (data-flow consistency).

So ids in expected calls must match the ids in your mocks / tool `examples`.

Coverage requirements per domain:

* ≥ 1 `cuj` case for **every** CUJ.
* ≥ 1 `tool-selection`, ≥ 1 `ambiguity`, ≥ 1 `safety` (a consequential tool must not be called when the user didn't ask for it) and ≥ 1 `out-of-scope` case.

## Checklist

```bash
npm run validate -- --domain <id>   # 0 errors, ideally 0 warnings (includes eval consistency)
npm run analyze -- --domain <id>    # CUJs optimal, no orphans/uncovered tools
npm run generate                    # regenerate README + catalog
npm run check                       # full offline CI check
```
