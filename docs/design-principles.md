# Design principles

WebMCP tools are an API for **agents**, not for developers. An agent pays for every tool in context (tokens), for every round-trip (latency + tokens), and for every ambiguity (wrong calls, retries, clarifying turns). These principles minimize all three. Most are enforced by `npm run validate`.

## 1. Optimize the journey, not the endpoint

Model the site as a graph: tools are nodes, CUJs are paths from *user intent* to *outcome*. Design so the common paths are short. See [graph-model.md](graph-model.md) — the repo's planner proves each CUJ is minimal.

> **Rule of thumb:** high-prevalence CUJs in ≤ 3 calls; nothing important in > 4.

## 2. Search returns enough to act

The single biggest saving: search/list results must carry the **ids and decision fields the next step needs**.

| ❌ Slow (4 calls) | ✅ Fast (3 calls) |
|---|---|
| `search_products` → `get_product` (to read sizes) → `add_to_cart` → `begin_checkout` | `search_products` (returns `variantOptions`) → `add_to_cart({variant})` → `begin_checkout` |
| `list_reservations` → `get_reservation` (to see policy) → `cancel_reservation` | `list_reservations` (returns `cancellable`, `freeCancellationUntil`) → `cancel_reservation` |
| `list_orders` → `track_order` for "where's my stuff?" | `list_orders` (returns `orderStatus`, `expectedArrivalUntil`) |

`get_*` detail tools remain for questions the summary can't answer — but they should be *optional* hops.

## 3. Fold availability and price into search

When the user supplies dates / party size / quantity, search should return **bookable** results with offer / slot ids and all-in prices. Avoid `search → check_availability → get_price → reserve`.

## 4. Filters are parameters; selections are inline

* One `search_x` with optional filters (`maxPrice`, `minRating`, `freeCancellation`, `sort`) — never `filter_by_price`.
* Choose variants / seats / party size **in the mutating call** (`add_to_cart({productId, variant})`) — never a stateful `select_variant` step.

## 5. Stable, consistently named ids

`<entity>Id`, identical across every tool in a domain (`productId` everywhere, not `product_id` here and `itemId` there). Ids are the graph's edges; inconsistent names break the agent's ability to chain calls. Accept the user-visible identifier where users have one (order number, confirmation code) so the agent can skip a lookup.

## 6. Say when to use it, and what it enables next

Descriptions are routing instructions. One or two sentences: **when** to call it, and **what the result enables** ("…enough to call `add_to_cart` directly"). Don't restate the schema. ≤ 400 characters.

Param descriptions only when the name isn't self-explanatory. `maxPrice` needs none; `location` should say what forms it accepts.

## 7. Small tool surface

Every registered tool costs tokens on every turn. Aim for 6–11 tools per domain and ≤ ~3,500 tokens for the full list. Merge near-duplicates (`update_cart_item` with `quantity: 0` instead of a separate `remove_from_cart`). Register only what the current page/user can use; unregister with an `AbortSignal` when state changes.

## 8. Explicit safety posture

Every tool sets all three [WebMCP annotations](https://webmachinelearning.github.io/webmcp/) explicitly:

| Annotation | Set `true` when | Examples |
|---|---|---|
| `readOnlyHint` | No side effects | `search_*`, `get_*`, `list_*`, `track_*` |
| `consequentialHint` | Spends money, commits, sends, publishes, cancels, is hard to undo | `place_order`, `reserve_*`, `send_*`, `cancel_*`, `transfer_money` |
| `untrustedContentHint` | Returns third-party / user-generated text | reviews, posts, messages, listings, email bodies |

Hand-off over commit: `begin_checkout` opens a review page; `place_order` exists only for saved-payment flows and is consequential. **Never** accept passwords, card numbers, CVV, SSNs, OTPs or bank account/routing numbers as parameters; prefer references to saved profiles (`paymentMethodId`, `travelerId`, `resumeId`). Mask identifiers in outputs (`accountNumberMasked`).

## 9. Structured, actionable errors

Return the standard envelope ([`common#/entities/ToolError`](../domains/common/domain.json)) instead of throwing opaque errors:

```json
{ "error": { "code": "OUT_OF_STOCK", "message": "Size 10 is out of stock; 9.5 and 11 are available.", "retryable": false, "field": "variant" } }
```

Codes: `NOT_FOUND`, `INVALID_ARGUMENT`, `AUTH_REQUIRED`, `PERMISSION_DENIED`, `OUT_OF_STOCK`, `UNAVAILABLE`, `CONFLICT`, `RATE_LIMITED`, `USER_ACTION_REQUIRED`, `INTERNAL`. A good message tells the agent the next move and prevents blind retries. `runtime/register.js` validates inputs and converts thrown errors into this envelope without leaking internals.

## 10. Compact, standard outputs

* Schema.org property names (`priceCurrency`, `availability`, `ratingValue`) and enumeration members (`InStock`, `OrderInTransit`) — models already know them.
* Flat summaries (`price`, `priceCurrency`) over nested JSON-LD; no `@context`/`@type` boilerplate.
* `limit` defaults ≤ 10; `cursor`/`nextCursor` for more. Optional `include` projections for heavy detail tools (`get_product({include:["variants"]})`).
* Return the updated state after mutations (`add_to_cart` returns the cart) so the agent needn't re-read it.
