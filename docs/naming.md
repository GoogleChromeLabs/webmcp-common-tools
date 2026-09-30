# Naming guide

Consistent names are the point of this catalog: if every lodging site calls its search tool `search_lodging`, agents learn it once and route correctly everywhere. Names are built from two vocabularies:

* **Verbs** — a fixed list in [`lib/vocab.mjs`](../lib/vocab.mjs), each mapped to a Schema.org `Action` and an annotation posture (read-only / consequential).
* **Nouns** — [Schema.org](https://schema.org) types (validated against the vendored snapshot in `vendor/schemaorg-terms.json`). Where Schema.org has no fitting type, a domain declares a `vocabularyExtension` with a written rationale.

## Tool names

```
<verb>_<noun>[_<qualifier>]      snake_case, 1–128 chars, [a-z0-9_]
```

| Rule | Good | Avoid |
|---|---|---|
| Verb from the canonical list | `search_products` | `find_products`, `lookup_products`, `productSearch` |
| Plural noun for search/list, singular for one entity | `search_products`, `get_product` | `search_product`, `get_products` (for one id) |
| Schema.org noun, not a brand/UI term | `search_lodging`, `reserve_lodging` | `search_stays`, `search_properties`, `book_hotel` |
| Filters are params, not tools | `search_products({maxPrice})` | `filter_products_by_price` |
| Collections the user owns use `list_` | `list_orders`, `list_reservations` | `get_my_orders`, `search_orders` |
| Starting a hand-off flow uses `begin_` | `begin_checkout` | `checkout`, `start_payment` |
| Commit actions use their Action verb | `place_order`, `reserve_table`, `schedule_appointment` | `confirm`, `submit`, `do_booking` |
| Reserve (Schema.org `ReserveAction`) over "book" | `reserve_flight` | `book_flight` |

## Key noun decisions

| Concept | Use | Schema.org anchor | Rejected alternatives & why |
|---|---|---|---|
| Place to stay | **lodging** (`search_lodging`, `lodgingId`) | `LodgingBusiness`, `LodgingReservation`, `Accommodation` | *hotel* (excludes rentals/hostels), *stay/property* (not Schema.org; *property* collides with real estate) |
| Room/unit option within a lodging | **accommodation** / rate offer (`offerId`) | `Accommodation`, `Offer` | *room* (excludes whole-home rentals) |
| Restaurant | **restaurant** (`restaurantId`) | `Restaurant` ⊂ `FoodEstablishment` | *venue*, *place* |
| Table booking | **table** (`reserve_table`) | `FoodEstablishmentReservation` | `book_restaurant` |
| Shopping product | **product** (`productId`) | `Product` | *item* (ambiguous with `OrderItem`) |
| Cart line | **lineItemId** | pre-`OrderItem` | *cartItemId* |
| Purchased line | **orderItemId** | `OrderItem` | |
| Parcel shipment | **delivery** / tracking | `ParcelDelivery` | *package*, *shipment* as nouns in tool names |
| Home for sale/rent | **listing** (`search_listings`, `listingId`) | `RealEstateListing`, `Residence` | *property* (collides with lodging), *home* |
| Job ad | **jobs** (`search_jobs`, `jobPostingId`) | `JobPosting` | *positions*, *openings* |
| Ticketed happening | **events** (`search_events`, `eventId`) | `Event` | *shows* |
| Seat/admission | **tickets** / ticket offers (`offerId`) | `Ticket`, `Offer` | |
| Doctor | **provider** in UI, typed as `Physician` (`physicianId`) | `Physician`, `MedicalClinic` | *doctor* in ids |
| Appointment | **appointment** (vocabulary extension) | `Reservation`/`ScheduleAction` | Schema.org has no `Appointment` type |
| Video / episode / film | **videos** (`videoId`), `Movie`, `TVSeries`, `Episode` | `VideoObject`, `CreativeWork` | *content*, *titles* |
| News story | **articles** (`articleId`) | `NewsArticle` | *stories*, *posts* |
| Social post | **posts** (`postId`) | `SocialMediaPosting` | *tweets*, *statuses* |
| Direct message | **messages** (`conversationId`, `messageId`) | `Message`, `Conversation` | *DMs*, *chats* |
| Bank account | **accounts** (`accountId`, masked numbers only) | `BankAccount` | |
| Money movement | **transfer** (`transfer_money`) | `MoneyTransfer`, `TransferAction` | *send_money* for own accounts |
| Weather forecast | **forecast** (vocabulary extension) | — | Schema.org has no forecast type |

## Parameter & property names

* camelCase; reuse Schema.org property names where one fits: `checkinTime`, `checkoutTime`, `numAdults`, `numChildren`, `startDate`, `endDate`, `priceCurrency`, `availability`, `ratingValue`, `reviewCount`, `servesCuisine`, `partySize`, `departureAirport`, `arrivalAirport`, `datePosted`, `employmentType`, `baseSalary`, `numberOfBedrooms`, `floorSize`, `addressLocality`.
* Opaque ids are `<entity>Id` and **spelled identically across every tool in a domain** (this is what creates graph edges). Never `_id`, `ID`, or `id` alone.
* Location input: `location` (free text: city, address, airport code or "near me") unless the domain needs structured codes (`departureAirport`: IATA).
* Dates `YYYY-MM-DD` (`format: date`), timestamps ISO 8601 with offset (`format: date-time`).
* Money in outputs: flat `price` / `totalPrice` + `priceCurrency` on summaries; nested `PriceSpecification` (`common#/entities/PriceSpecification`) where a tool returns several amounts.
* Enumerations: use Schema.org enumeration members verbatim (`InStock`, `OrderInTransit`, `ReservationConfirmed`, `EventScheduled`, `NewCondition`); use short snake_case strings only where Schema.org has none (`sort: "price_asc"`).
* Pagination: `limit` (default ≤ 10, max ≤ 50) and `cursor` → `nextCursor`.
* Never accept credentials, full card numbers, CVV, government ids or OTPs as params. Never return full account numbers — use `…Masked` (e.g. `accountNumberMasked: "••••1234"`).
* Ratings: `ratingValue` is normalized to a **0–5** scale (`bestRating: 5`) even where the site shows 0–10, so agents can compare and filter (`minRating`) consistently across sites.
* Role-qualified ids (`fromAccountId`, `toAccountId`) are fine and preferred when a tool takes two ids of the same entity; the planner maps them to the base fact (see [graph-model.md](graph-model.md#nodes)).

## One name, many domains

Some intents recur across domains with domain-specific parameters: `add_to_cart` (commerce: `productId`; food: `menuItemId`), `track_order`, `list_orders`, `schedule_appointment` (health, local services), `search_articles` / `get_article` (news, encyclopedias), `send_message` (hosts, social). Same name means same intent, so agents' priors carry over. A site that spans several domains registers **one** tool with the union of the parameters (for example `add_to_cart` accepting `productId` *or* `menuItemId`) rather than two similarly named tools. The current list is in [reports/graph-metrics.md](../reports/graph-metrics.md#tool-names-shared-across-domains).

Tools needed identically by many domains live in `common` (reservations, site search, support) or `commerce` (checkout) and are imported with `{"$ref": "common#list_reservations"}`, so there is exactly one definition.
