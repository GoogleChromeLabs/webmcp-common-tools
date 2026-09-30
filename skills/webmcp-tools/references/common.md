# Common (cross-domain) (`common`)

Tools almost every site can expose regardless of vertical: site and help search, current-page context, preferences, support, and a generic reservation lifecycle reused by lodging, dining, transportation and events.

Examples: amazon.com, booking.com, chase.com, nytimes.com, opentable.com. Schema.org: WebSite, WebPage, Article, Reservation, ContactPoint, PriceSpecification, PostalAddress.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [RU] Full-text search across this website's pages and content. Use only when no domain-specific search tool (e.g. search_products) fits the request.
search_site(query: string, limit?: integer) => { results: { name: string, url: string, snippet?: string, pageType?: string }[] }

// [R] Search help, FAQ and policy articles (returns, shipping, cancellation, account). Returns the answer excerpt directly so a follow-up fetch is rarely needed.
search_help_articles(query: string, limit?: integer) => { articles: { articleId: string, headline: string, answerExcerpt?: string, url: string }[] }

// [R] Describe the page the user is viewing: its type and main entity (with id). Call first when the user says 'this', 'it' or 'here' instead of searching.
get_current_page() => { url: string, name?: string, pageType: string, mainEntity?: { type?: string, idParam?: string, id?: string, name?: string } }

// [W] Change display preferences for this site: language, currency, region or unit system. Only provided fields change.
set_site_preferences(inLanguage?: string, priceCurrency?: string, addressCountry?: string, unitSystem?: "metric"|"imperial") => { inLanguage?: string, priceCurrency?: string, addressCountry?: string, unitSystem?: string }

// [W] Open a support conversation or case about a topic, optionally linked to an order or reservation. Returns the channel and expected wait. Does not send anything to third parties.
contact_support(topic: "order"|"reservation"|"billing"|"account"|"technical"|"other", message?: string, orderId?: string, reservationId?: string, channel?: "chat"|"callback"|"email") => { caseId: string, channel: string, estimatedWaitMinutes?: integer, url?: string }

// [RA] List the signed-in user's reservations (stays, tables, flights, tickets, rentals), soonest first. Each item includes status, times, price and whether it can still be cancelled for free.
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [RA] Full details of one reservation by id or confirmation number: guests, address, policies, check-in instructions and modification options.
get_reservation(reservationId: string) => { reservation: ReservationSummary, underName?: string, address?: PostalAddress, cancellationPolicy?: string, instructions?: string, modifiable?: boolean }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs.
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Answer a policy / help question** (high, 1 call): `search_help_articles({ query: $user.query })`
- **Resolve 'this' to an entity on the current page** (high, 1 call): `get_current_page()`
- **Find a page on the site** (medium, 1 call): `search_site({ query: $user.query })`
- **Switch display currency or language** (low, 1 call): `set_site_preferences({ priceCurrency: $user.priceCurrency })`
- **Reach customer support about an order** (medium, 1 call): `contact_support({ topic: "order", orderId: $user.orderId, message: $user.message })`
- **Cancel an upcoming reservation** (high, 2 calls): `list_reservations({ timeframe: "upcoming", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
- **Look up a reservation by confirmation number** (medium, 1 call): `get_reservation({ reservationId: $user.reservationId })`
