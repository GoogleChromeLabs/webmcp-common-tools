# Research methodology

This document explains how the research inputs in this directory were produced and
how they feed the per-domain WebMCP tool catalog.

- [`top-origins.json`](./top-origins.json) — curated seed set of 100 consumer-facing
  web origins, each classified into one or more business domains, with the top user
  journeys observed on its primary surfaces.
- `methodology.md` — this file.

## Purpose

The catalog recommends WebMCP tool definitions **per business domain** (commerce,
lodging, transportation, …) rather than per site. To decide which domains exist,
and which critical user journeys (CUJs) each domain's tools must support, we need a
grounded, reviewable sample of real sites. `top-origins.json` is that sample. It is
an input to domain and CUJ design, not a product ranking.

## How origins were selected

The seed set has two tiers, recorded in each entry's `selectionBasis`:

1. **`traffic-rank` (56 origins).** The highest-traffic consumer origins globally,
   cross-referenced from public rankings — [Tranco](https://tranco-list.eu/),
   Similarweb top websites, and [Cloudflare Radar](https://radar.cloudflare.com/domains)
   domain rankings. Where lists disagree we used editorial judgment to keep origins
   that appear near the top of several lists.
2. **`category-leader` (44 origins).** Well-known leaders in a vertical, added so
   that **every in-scope domain has at least three exemplar origins**. Three is the
   minimum needed to distinguish a domain-generic journey from one site's quirk.

### Exclusions

- Infrastructure, CDN, ad-tech and API origins (e.g. `googleapis.com`, `gstatic.com`,
  `akamai*`, `cloudflare.com`, `doubleclick.net`) — they have no user-facing tasks.
- Adult sites.
- Near-duplicate country TLDs of an already-listed brand (e.g. `amazon.de`,
  `google.co.in`); the `.com` (or canonical) origin stands in for the brand.
- Origins are recorded as registrable domains. The one deliberate exception is
  `gemini.google.com`, a distinct product surface from `google.com`.

### About `rank`

> Ranks are **approximate and editorial**. They reflect a rough global-traffic
> ordering for the `traffic-rank` tier (1–56) followed by the `category-leader`
> tier (57–100) grouped by domain. They are **not** an authoritative ranking and
> should not be cited as one. Traffic lists shift month to month, and different
> vendors measure different things (DNS lookups, panel visits, backlinks).

## Domain classification rubric

Each origin lists 1–3 domain ids in `domains[]`; the **first is primary**.

- **Primary domain** = the domain of the site's dominant revenue- or usage-driving
  task on its primary web surface. `booking.com` → `lodging`; `espn.com` →
  `news-and-publishing`; `twitch.tv` → `media-streaming`.
- **Secondary domains** are added only for major additional surfaces a meaningful
  share of users actually use: `amazon.com` → `commerce` + `media-streaming`
  (Prime Video); `facebook.com` → `social-and-messaging` + `commerce`
  (Marketplace) + `events-and-ticketing` (Events); `craigslist.org` → `commerce`
  + `real-estate` + `jobs`.
- **`common` is never listed.** It is the implicit cross-cutting domain (search box,
  sign-in state, navigation, cart-less account tasks, etc.) shared by all sites.
- Ties are broken toward the domain whose tools the site would most plausibly
  implement first.

### Coverage

| `coverage` | Meaning |
| --- | --- |
| `covered` | Primary domain is in scope for the current catalog. |
| `planned` | Primary domain is `gaming`, `developer-tools`, or `ai-assistants`; tracked but not yet authored. |
| `out-of-scope` | The origin is not meaningfully task-oriented on the web (e.g. `telegram.org`, mostly a download page). |

Current totals: 91 covered, 8 planned, 1 out-of-scope.

## Domain summary

Counts include every appearance in `domains[]` (primary or secondary); the
"primary" column counts only first-listed domains. Computed from
`top-origins.json`.

| Domain id | Origins | Primary | Example origins |
| --- | ---: | ---: | --- |
| `commerce` (WIP: Coming soon) | 19 | 11 | amazon.com, ebay.com, walmart.com, etsy.com, target.com |
| `food-and-dining` | 7 | 4 | doordash.com, ubereats.com, opentable.com, instacart.com |
| `lodging` | 5 | 5 | booking.com, airbnb.com, expedia.com, marriott.com |
| `transportation` | 5 | 3 | united.com, delta.com, uber.com, expedia.com |
| `media-streaming` | 9 | 4 | youtube.com, netflix.com, spotify.com, twitch.tv |
| `news-and-publishing` | 11 | 8 | cnn.com, nytimes.com, bbc.com, espn.com |
| `social-and-messaging` | 14 | 10 | facebook.com, instagram.com, x.com, reddit.com |
| `finance` | 7 | 6 | paypal.com, chase.com, bankofamerica.com, fidelity.com |
| `productivity` | 8 | 7 | live.com, office.com, dropbox.com, notion.so |
| `jobs` | 4 | 2 | indeed.com, glassdoor.com, linkedin.com, craigslist.org |
| `real-estate` | 4 | 3 | zillow.com, realtor.com, redfin.com, craigslist.org |
| `events-and-ticketing` | 5 | 4 | ticketmaster.com, eventbrite.com, stubhub.com, fandango.com |
| `health` | 4 | 4 | webmd.com, mayoclinic.org, cvs.com, zocdoc.com |
| `local-services` | 4 | 3 | yelp.com, angi.com, thumbtack.com, zocdoc.com |
| `education` | 4 | 3 | coursera.org, duolingo.com, khanacademy.org, wikipedia.org |
| `search-and-reference` | 10 | 10 | google.com, wikipedia.org, bing.com, imdb.com |
| `weather` | 3 | 2 | weather.com, accuweather.com, msn.com |
| `shipping-and-logistics` | 3 | 3 | usps.com, ups.com, fedex.com |
| `gaming` *(planned)* | 6 | 3 | roblox.com, steampowered.com, epicgames.com, twitch.tv |
| `developer-tools` *(planned)* | 2 | 2 | github.com, stackoverflow.com |
| `ai-assistants` *(planned)* | 4 | 3 | chatgpt.com, gemini.google.com, claude.ai, bing.com |

## How CUJs are derived

1. **Observe.** For each origin, list the top tasks a user performs on its primary
   surfaces (home page, search/results, detail page, account area). These are the
   `observedJourneys` phrases — short, lowercase, verb-first ("track a package").
2. **Prioritize.** Rank tasks by **frequency × value**: how often users do it, and
   how much it matters to the user and the business when it succeeds (a checkout
   outranks "read faq").
3. **Generalize.** Collapse site-specific variants into a domain-generic journey.
   "Book a genius bar appointment", "book a reservation" (OpenTable) and "book an
   appointment" (Zocdoc) differ by domain; "search for a hotel" (Booking, Expedia,
   Marriott) and "search for a stay" (Airbnb) collapse into one lodging CUJ.
   Brand vocabulary ("robux", "zelle", "prime") is stripped.
4. **Validate.** A CUJ is kept for a domain only if it is observed on at least two
   of that domain's exemplar origins, or is clearly essential (e.g. "cancel a
   reservation").

## How CUJs map to tool graphs

Each domain defines a graph of tools (nodes) connected by the entities they
produce and consume (edges). A CUJ is expressed as a **minimal traversal** of that
graph — the shortest sequence of tool calls that completes the journey, e.g.
`searchLodging → getLodgingOffer → createReservation`. If a CUJ cannot be traversed
with existing tools, that gap drives a new tool; if a tool participates in no CUJ,
it is a candidate for removal. See [`docs/graph-model.md`](../docs/graph-model.md).

## Entity naming with Schema.org

Tool inputs and outputs are named after [Schema.org](https://schema.org/) types and
properties where a good match exists (`Product`, `Offer`, `LodgingReservation`,
`FlightReservation`, `Event`, `JobPosting`, `ParcelDelivery`, …). This keeps
vocabulary consistent across domains and lets sites reuse existing structured-data
markup. Deviations and conventions are documented in
[`docs/naming.md`](../docs/naming.md).

## Known limitations and biases

- **US/English-centric.** Category leaders skew to US brands (USPS, Chase, Zillow);
  regional leaders (e.g. Rakuten, Mercado Libre, Flipkart, Swiggy) are
  under-represented. Domains should still generalize, but journeys like "look up a
  zip code" are locale-specific.
- **Logged-out observation.** Journeys were inferred mainly from public, logged-out
  surfaces and common knowledge of signed-in flows; account-only tasks may be
  under-counted.
- **B2B underrepresented.** The set is consumer-facing by design; enterprise SaaS,
  admin consoles and developer platforms are thin (and partly `planned`).
- **Web surface only.** Apps whose primary surface is native (Telegram, much of
  WhatsApp and TikTok usage) are judged by their web surface.
- **Point-in-time.** Traffic and product surfaces change; `asOf` records when the
  snapshot was taken.
- **Editorial judgment.** Primary-domain choice and journey lists are curated, not
  measured. Review is by pull request.

## Refreshing

To check the seed set against a newer traffic list, download a Tranco CSV
(`rank,domain` rows) and run:

```sh
npm run refresh:origins -- path/to/tranco.csv
```

The script takes the top-N domains from the CSV and diffs them against the
classified origins in `top-origins.json`, reporting (a) high-traffic origins that
are not yet classified and (b) classified `traffic-rank` origins that have fallen
out of the top-N. It does not rewrite the file; a human reviews the diff, applies
the exclusion rules above, classifies new origins with the rubric, keeps every
in-scope domain at ≥ 3 exemplars, updates `asOf`, and regenerates the domain
summary table in this document.
