---
name: webmcp-tools
description: Design and implement WebMCP tools (document.modelContext.registerTool) for a website using a catalog of recommended, Schema.org-aligned tool definitions for common business domains (lodging, dining, travel, finance, media, news, social, jobs, real estate, health, and more). Use when adding agent/WebMCP support to a site, naming or reviewing WebMCP tools, or writing evals for agent tool calling.
---

# WebMCP tools skill

Help a website owner expose the right WebMCP tools — standard names, lean schemas, correct safety annotations — so agents complete the site's critical user journeys (CUJs) in the fewest calls and tokens.

## Resources

* `references/<domain>.md` — compact catalog per domain: tool signatures (TypeScript-style), annotation flags, entities, and optimal CUJ paths. Start with `references/common.md` (cross-domain tools) plus the site's domain(s).
* Full definitions with JSON Schemas and examples: `dist/catalog.json` in the repo (package `webmcp-common-tools`), or `domains/<id>/domain.json`.
* Principles: `docs/design-principles.md`, naming: `docs/naming.md`, graph model: `docs/graph-model.md`, evals: `docs/evals.md`.

Available domains: common, food-and-dining, lodging, transportation, events-and-ticketing, media-streaming, news-and-publishing, social-and-messaging, finance, productivity, jobs, real-estate, health, local-services, education, search-and-reference, weather, shipping-and-logistics.

Commerce & Retail (`commerce`): WIP, coming soon. There are no catalog tools for it yet.

## Workflow

1. **Identify domains.** From the site's purpose and primary pages, pick 1–3 domains (e.g. a hotel chain = `lodging`; a restaurant marketplace with table booking and delivery = `food-and-dining`; a travel site = `transportation` + `lodging`). Always include relevant `common` tools (help search, current page, support).
2. **Read the references** for those domains only (keep context small).
3. **List the site's top CUJs** (5–10). Map each to a catalog CUJ; note journeys the catalog lacks.
4. **Select tools.** Take only tools that serve those CUJs. Keep catalog names, param names and `…Id` spellings **unchanged** — consistency across sites is what lets agents generalize. Drop optional params the site can't support; don't rename.
5. **Adapt, don't fork.** Allowed: remove unsupported optional params/enum values, add site-specific optional filters (camelCase, Schema.org property names where possible), tighten descriptions with site facts. Not allowed: changing verbs/nouns, making consequential tools non-consequential, accepting credentials/card numbers/OTPs as params.
6. **Check the fast paths.** For each CUJ, confirm each tool's output contains what the next call needs (ids, variant options, slot/offer ids, cancellability). If the site's API forces an extra lookup, do it *inside* the tool implementation rather than adding a tool.
7. **Implement.** Use `runtime/register.js` (validates input, safe error envelope, AbortSignal unregistration):

   ```js
   import catalog from 'webmcp-common-tools/catalog.json' with { type: 'json' };
   import { registerDomainTools, ToolError } from 'webmcp-common-tools/runtime';

   await registerDomainTools(document.modelContext, catalog, 'lodging', {
     search_lodging: async ({ location, checkinTime, checkoutTime, maxPrice, sort, limit = 10 }, { signal }) => {
       const r = await fetch(`/api/search?${new URLSearchParams({ q: location, in: checkinTime ?? '', out: checkoutTime ?? '', max: maxPrice ?? '', sort: sort ?? '', limit })}`, { signal });
       return toLodgingSummaries(await r.json()); // map to the catalog outputSchema
     },
     reserve_lodging: async ({ offerId, specialRequests }) => {
       const res = await bookingApi.reserve(offerId, { specialRequests });
       if (res.soldOut) throw new ToolError('UNAVAILABLE', `Offer ${offerId} is no longer available; search again for current offers`, { field: 'offerId' });
       return { reservation: toReservationSummary(res.reservation), confirmationNumber: res.confirmationNumber };
     },
   });
   ```

   Without the helper: call `document.modelContext.registerTool({ name, title, description, inputSchema, annotations, execute })` with fields copied from the catalog (`outputSchema`, `examples`, `schemaOrg` are documentation only). Register tools only on pages/states where they work; unregister via the `signal` option when state changes (e.g. sign-out).
8. **Return catalog-shaped results.** Match `outputSchema` field names (Schema.org terms, flat `price`/`priceCurrency`, enumeration members like `InStock`). Return the updated state after mutations. Use the error envelope `{ error: { code, message, retryable, field? } }` with actionable messages.
9. **Security review.** Consequential tools (orders, reservations, payments, sending, cancelling) must keep `consequentialHint: true` and enforce server-side authorization and CSRF protection like any other request; tools returning reviews/posts/messages keep `untrustedContentHint: true`; never log tool inputs containing personal data; mask account identifiers.
10. **Evals.** Each domain's `evals.json` is already in native [`webmcp-evals`](https://github.com/GoogleChromeLabs/webmcp-tools/tree/main/webmcp-evals) format. Copy it, replace mocks with anonymized real responses, add site-specific journeys, and run `npm run validate` (offline consistency) and live evals via `npm run eval -- --model google:gemini-3.5-flash-lite` or directly via `npx webmcp-evals browser -u <url> -e domains/<id>/evals.json` (or `smoke --filter <case>` for tool-calling cases) to measure pass rate, tool calls, and token usage.

## Naming quick reference

`verb_noun` snake_case. Verbs: search, get, list (user's own), check, track, compare, add, remove, update, set, save, create, follow, subscribe, like, play, begin, join, download, contact, place, reserve, request, schedule, checkin, cancel, send, reply, post, share, write, apply, pay, transfer, return, rsvp, enroll, delete, report, redeem. Nouns from Schema.org (`lodging` not hotel/stay/property; `listing` for real estate; `events`, `jobs`, `articles`, `posts`). Ids: `<entity>Id`, identical across tools.

## When the catalog doesn't fit

Design new tools with the same rules: verb from the list, Schema.org noun, all three annotations explicit, search results that carry next-step ids, filters as params, ≤ 12 tools per site section. Consider contributing the domain back (see CONTRIBUTING.md).
