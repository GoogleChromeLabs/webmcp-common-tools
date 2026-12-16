# WebMCP Common Tools

**Recommended WebMCP tool definitions for the most common kinds of websites** — This is an experimental project aimed at providing a head start to your WebMCP implementation by offering a common tool catalog to pick tool definitions from. Named with Schema.org vocabulary, designed as a graph so agents reach outcomes in the fewest calls and tokens, and backed by evals.

[WebMCP](https://webmachinelearning.github.io/webmcp/) lets a page expose JavaScript "tools" to browser agents via `document.modelContext.registerTool()`. Every site then has to decide: *what tools, named what, taking which params, returning what?* This repo is a head start. Pick your business domain, copy the tools you need, keep the names.

```text
research/top-origins.json  →  19 business domains  →  CUJs per domain  →  tool graph  →  evals
   (100 top web origins)        (lodging, dining…)      (critical user     (tools = nodes,   (structural +
                                                         journeys)          CUJs = shortest    live-model)
                                                                            paths)
```

## Domains

<!-- catalog:start -->
| Domain | Tools | CUJs | Example origins |
|---|---:|---:|---|
| [Common (cross-domain)](domains/common/README.md) | 8 | 7 | amazon.com, booking.com, chase.com, nytimes.com |
| Commerce & Retail | — | — | _WIP: Coming soon_ |
| [Education & Online Learning](domains/education/README.md) | 8 | 8 | coursera.org, duolingo.com, khanacademy.org |
| [Events & Ticketing](domains/events-and-ticketing/README.md) | 8 | 9 | ticketmaster.com, eventbrite.com, stubhub.com, fandango.com |
| [Banking & Investing](domains/finance/README.md) | 11 | 9 | chase.com, bankofamerica.com, paypal.com, fidelity.com |
| [Food & Dining](domains/food-and-dining/README.md) | 11 | 6 | opentable.com, doordash.com, ubereats.com, yelp.com |
| [Health & Pharmacy](domains/health/README.md) | 10 | 8 | webmd.com, mayoclinic.org, cvs.com, zocdoc.com |
| [Jobs & Careers](domains/jobs/README.md) | 8 | 8 | indeed.com, linkedin.com, glassdoor.com, craigslist.org |
| [Local Services](domains/local-services/README.md) | 8 | 7 | yelp.com, angi.com, thumbtack.com |
| [Lodging](domains/lodging/README.md) | 9 | 9 | booking.com, airbnb.com, expedia.com, marriott.com |
| [Media Streaming](domains/media-streaming/README.md) | 10 | 9 | youtube.com, netflix.com, spotify.com, twitch.tv |
| [News & Publishing](domains/news-and-publishing/README.md) | 8 | 9 | nytimes.com, cnn.com, bbc.com, theguardian.com |
| [Productivity (mail, calendar, docs, meetings)](domains/productivity/README.md) | 12 | 9 | live.com, office.com, yahoo.com, zoom.us |
| [Real Estate](domains/real-estate/README.md) | 10 | 9 | zillow.com, realtor.com, redfin.com, craigslist.org |
| [Search & Reference](domains/search-and-reference/README.md) | 9 | 9 | google.com, bing.com, duckduckgo.com, wikipedia.org |
| [Shipping & Logistics](domains/shipping-and-logistics/README.md) | 8 | 8 | usps.com, ups.com, fedex.com |
| [Social & Messaging](domains/social-and-messaging/README.md) | 12 | 9 | facebook.com, instagram.com, x.com, reddit.com |
| [Transportation](domains/transportation/README.md) | 12 | 9 | united.com, delta.com, expedia.com, booking.com |
| [Weather](domains/weather/README.md) | 5 | 7 | weather.com, accuweather.com, msn.com, yandex.ru |
<!-- catalog:end -->

Each domain page shows the tool graph, every CUJ with its optimal call sequence, and for every tool the parameters (required/optional), return object, annotations, Schema.org mapping and an example. See also [docs/catalog.md](docs/catalog.md) and [reports/graph-metrics.md](reports/graph-metrics.md).

## Example: lodging

```mermaid
flowchart LR
  user(("user intent")) --> search_lodging
  search_lodging -->|lodgingId| get_lodging
  search_lodging -.->|offerId, only if user asked to book| reserve_lodging
  get_lodging -.->|offerId| reserve_lodging
```

"Book the cheapest hotel in Lisbon with free cancellation for Oct 3–5" is **2 calls**. With dates, `search_lodging` returns bookable offers, so no `get_lodging` detour is needed:

```ts
search_lodging(location: string, checkinTime?, checkoutTime?, numAdults?, numChildren?, numberOfRooms?, maxPrice?, freeCancellation?, lodgingType?, amenityFeature?, minRating?, sort?, limit?, cursor?)
  => { items: { lodgingId, name, lodgingType, starRating?, ratingValue?, reviewCount?, addressLocality?, url?, offers?: { offerId, name, totalPrice, priceCurrency, refundable?, freeCancellationUntil? }[] }[], nextCursor? }
reserve_lodging(offerId: string, guestName?, specialRequests?) => { reservation: ReservationSummary, confirmationNumber? }   // consequential: only when the user asked to book
```

## Using it on your site

```bash
npm install webmcp-common-tools   # or copy dist/catalog.json + runtime/register.js
```

```js
import catalog from 'webmcp-common-tools/catalog.json' with { type: 'json' };
import { registerDomainTools } from 'webmcp-common-tools/runtime';

const controller = new AbortController();
await registerDomainTools(document.modelContext, catalog, 'lodging', {
  search_lodging: async ({ location, checkinTime, checkoutTime }, { signal }) => mySearch(location, { checkinTime, checkoutTime, signal }),
  get_lodging: async ({ lodgingId }, { signal }) => myDetails(lodgingId, { signal }),
  reserve_lodging: async ({ offerId, specialRequests }) => myBooking.reserve(offerId, { specialRequests }),
}, { signal: controller.signal });   // controller.abort() unregisters
```

Only tools you implement are registered. Inputs are validated against the catalog schema before your code runs; thrown errors become the standard `{ error: { code, message, retryable } }` envelope without leaking internals.

**Using a coding agent?** Point it at the Agent Skill in [`skills/webmcp-tools/`](skills/webmcp-tools/SKILL.md). It walks through picking domains, selecting and adapting tools, implementing them and writing evals.

## Design principles (short version)

1. **Optimize journeys, not endpoints.** CUJs are shortest paths through the tool graph. CI fails if a declared path is longer than the planner's optimum.
2. **Search returns enough to act.** Results carry the ids and decision fields the next call needs.
3. **Filters are params; selections are inline.** One search tool; variants and seats are chosen in the mutating call.
4. **Standard names.** `verb_noun`, verbs mapped to Schema.org Actions, nouns from Schema.org types (`lodging`, not hotel/stay/property).
5. **Explicit safety.** Every tool sets `readOnlyHint`, `consequentialHint` and `untrustedContentHint`. No credentials or card numbers as params, and identifiers are masked.
6. **Small surface, compact outputs.** Aim for ≤ 12 tools and ≤ ~3.5k tokens per domain. Flat Schema.org-named fields.

Full rationale: [docs/design-principles.md](docs/design-principles.md) · [docs/naming.md](docs/naming.md) · [docs/graph-model.md](docs/graph-model.md) · [docs/evals.md](docs/evals.md) · [research/methodology.md](research/methodology.md)

## Repository layout

| Path | What |
|---|---|
| `domains/<id>/domain.json` | **Source of truth**: tools, entities, CUJs |
| `domains/<id>/evals.json` | Eval cases per domain |
| `domains/<id>/README.md` | Generated domain docs |
| `domains/coming-soon.json` | Domains listed as "WIP: Coming soon" in generated tables |
| `dist/catalog.json` | Generated, fully resolved catalog (what sites consume) |
| `skills/webmcp-tools/` | Agent Skill + generated compact references |
| `runtime/register.js` | Browser helper around `document.modelContext.registerTool` |
| `lib/`, `scripts/` | Zero-dependency validator, planner, generator, and `webmcp-evals` runner wrapper |
| `research/` | Top-100 origin classification and methodology |
| `schema/` | JSON Schemas for `domain.json` / `evals.json` (editor autocompletion) |
| `reports/graph-metrics.md` | Generated per-domain and per-CUJ call/token metrics |
| `vendor/schemaorg-terms.json` | Schema.org vocabulary snapshot used for naming lint |

## Development

Requires Node ≥ 22. Zero runtime dependencies (`npm run check` runs with nothing installed; run `npm install` to install the `webmcp-evals` devDependency for live-model evals).

```bash
npm run validate          # lint names/annotations/schemas, validate CUJ bindings + optimality, eval files
npm run analyze           # graph metrics → reports/graph-metrics.md
npm run generate          # regenerate READMEs, dist/catalog.json, skill references
npm run eval              # live behavioral evals via `webmcp-evals local` (e.g. --domain lodging --model google:gemini-3.5-flash-lite)
npm test                  # unit + integration tests
npm run check             # everything CI runs
npm run serve             # static dev server at http://127.0.0.1:8787/ (loopback only)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/authoring.md](docs/authoring.md) to add or improve a domain.

## Status

The WebMCP API is still being incubated in the W3C Web Machine Learning Community Group, so names and shapes here may change with the spec. `outputSchema` is a repository extension used for documentation, data-flow validation and eval mocks. It is not passed to `registerTool`.

## License

Apache-2.0
