# Graph model

Each domain is treated as a **planning graph**. Tools are nodes; CUJs are the cheapest traversals from what the user says to what the user wants. The repo computes those traversals and fails CI when a declared CUJ is longer than necessary.

## Facts

A *fact* is something an agent knows at a point in a conversation:

| Kind | Example | Where it comes from |
|---|---|---|
| Entity id | `productId`, `reservationId`, `slotId` | a tool's output (any `…Id` property anywhere in `outputSchema`) or the user (`userProvides`) |
| State token | `cart:nonEmpty`, `checkout:started` | a tool's declared `effects`, or `initialState` |
| Plain value | `query`, `checkinTime`, `partySize` | the user's request (always assumed available; the agent can ask) |

## Nodes

For each tool the planner derives:

* **requires** = required input params ending in `Id`/`Ids` ∪ declared `preconditions` ∪ (per CUJ) optional id params the CUJ binds from an earlier step
* **provides** = every `…Id`/`…Ids` property reachable in `outputSchema` ∪ declared `effects`

An edge `A → B` exists when A provides a fact B requires.

Id names are compared in **canonical form**:

| Param / property | Canonical fact | Why |
|---|---|---|
| `trackIds` (array) | `trackId` | a list of ids needs the same producer as one id |
| `toAccountId`, `fromAccountId`, `recipientPersonId` | `accountId`, `personId` | role prefixes (`from`, `to`, `source`, `destination`, `origin`, `target`, `sender`, `recipient`, `parent`, `original`, `new`) don't change the entity |
| `flightOfferId` vs `carOfferId` | unchanged | entity-qualified names are *different* facts, so `search_rental_cars` never feeds `reserve_flight` |

**Optional ids bound by a CUJ.** Tools often accept one of several identifiers (`send_message` takes `conversationId` *or* `personId`; `create_email_draft` takes an optional `replyToMessageId`). When a CUJ step binds such an optional id from an earlier step (`"conversationId": "$steps.0.conversations.0.conversationId"`), the planner treats it as required *for that CUJ*. The journey "reply in my latest conversation" is then honestly two calls, without making the id required for every caller.

**Non-id values are not facts.** A free-text address from `search_places` passed to `get_directions`, or a slot's `startDate` passed to `create_calendar_event`, is not tracked, because the user could have supplied it directly. Model such journeys by their goal tool, or return an id (e.g. `slotId`) if the value really must come from the site.

```mermaid
flowchart LR
  user(("user intent")) --> search_products
  search_products -->|productId| add_to_cart
  add_to_cart -->|cart:nonEmpty| begin_checkout
  begin_checkout -->|checkoutId| place_order
  classDef c fill:#fef2f2,stroke:#ef4444
  class place_order c
```

## CUJs as shortest paths

A CUJ declares `userProvides` (starting facts) and a goal tool. The planner runs a breadth-first search over *fact sets*: at each step it may call any tool whose requirements are satisfied and that adds a new fact; it stops as soon as the goal tool is callable. The depth + 1 is the **minimum number of calls**.

`npm run validate` then checks the author's declared `path`:

| Check | Error |
|---|---|
| Every step's required params are bound | `E_CUJ_MISSING_ARG` |
| `$steps.N.x.y` bindings resolve in step N's `outputSchema`; `$user.x` is in `userProvides` | `E_CUJ_BAD_BINDING` |
| Required ids / state exist before each step | `E_CUJ_PRECONDITION` |
| Goal reachable at all | `E_CUJ_UNREACHABLE` |
| Declared length == planner optimum | `E_CUJ_SUBOPTIMAL` |

When `E_CUJ_SUBOPTIMAL` fires, the path contains a hop the data didn't need — usually a `get_*` inserted "to be safe". Either drop the hop, or — if the hop was needed to fetch a field the next step uses — **move that field into the earlier tool's output**. That is the core design loop of this repo: *change tool outputs until the natural path is the short path.*

## What the metric does and doesn't capture

* ✅ Data dependencies (ids), explicit state (cart, checkout), user-supplied values.
* ✅ Token cost estimates: tool list size + example payloads per step (`npm run analyze`).
* ❌ Semantic sufficiency: the planner can't know that a user asking "is it waterproof?" needs `get_product`. Encode such needs by making the CUJ's goal that tool.
* ❌ Clarifying turns. Those are measured by `ambiguity` evals instead.

## Metrics (`npm run analyze`)

Per domain: tool count, tool-list tokens, CUJ count, average and max calls, share of CUJs ≤ 3 calls, graph edges, orphan tools (require an id nothing produces), uncovered tools (no CUJ uses them). Written to [`reports/graph-metrics.md`](../reports/graph-metrics.md).
