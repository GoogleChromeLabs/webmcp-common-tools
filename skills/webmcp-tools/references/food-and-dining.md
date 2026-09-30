# Food & Dining (`food-and-dining`)

Restaurant discovery, table reservations and delivery/pickup ordering. search_restaurants returns bookable slotIds when a date/time/party size is given and matching menu items for dish queries, so booking a table is two calls and ordering a dish is three (checkout is shared with commerce).

Examples: opentable.com, doordash.com, ubereats.com, yelp.com, tripadvisor.com. Schema.org: Restaurant, FoodEstablishment, Menu, MenuItem, FoodEstablishmentReservation, Order, OrderItem, Review.

Extensions: Cart (Schema.org has no shopping-cart type; a food cart is a pre-Order collection of MenuItems from one restaurant (same concept as commerce's Cart).)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Find restaurants by name, cuisine or dish near a location. With date, time and partySize each result lists bookable table slots (slotId) for reserve_table; with a dish query and fulfillment delivery/pickup it lists matchingItems (menuItemId) for add_to_cart.
search_restaurants(query?: string, location?: string, fulfillment?: "dine_in"|"delivery"|"pickup", date?: string, time?: string, partySize?: integer, servesCuisine?: string, priceRange?: "$"|"$$"|"$$$"|"$$$$", minRating?: number, openNow?: boolean, sort?: "relevance"|"rating"|"distance"|"delivery_time", limit?: integer, cursor?: string) => { items: RestaurantSummary[], nextCursor?: string }

// [RU] Full details for one restaurant: menu sections with menuItemId, prices and options, opening hours, address and recent reviews. Use to browse a menu or answer questions search results don't cover; request only the sections you need.
get_restaurant(restaurantId: string, include?: ("menu"|"hours"|"reviews"|"policies")[]) => { restaurant: RestaurantSummary, address?: PostalAddress, telephone?: string, openingHours?: string[], menu?: { name?: string, items?: MenuItem[] }[], policies?: string, reviews?: { ratingValue?: number, reviewBody?: string, datePublished?: string }[] }

// [WCA] Book a table using a slotId from search_restaurants, under the signed-in user's name and phone. Only call when the user asked to book; the browser confirms first. Manage it afterwards with list_reservations / cancel_reservation.
reserve_table(slotId: string, partySize: integer, specialRequests?: string, seatingType?: string) => { reservationId: string, reservationStatus: "ReservationConfirmed"|"ReservationPending", restaurantName?: string, startTime: string, partySize?: integer, cancellationPolicy?: string }

// [W] Add a menu item to the delivery/pickup cart with options chosen inline. Ask the user if a requiredOptions group is unknown. A cart holds one restaurant; set startNewCart to replace a cart from another restaurant. Then call begin_checkout.
add_to_cart(menuItemId: string, options?: Record<string, string>, quantity?: integer, specialInstructions?: string, startNewCart?: boolean) => { cart: CartSummary }

// [WA] Reorder: copy every item from a past order (orderId from list_orders) into a fresh cart, replacing the current one. Returns the cart and any items no longer available. Then call begin_checkout.
add_order_to_cart(orderId: string) => { cart: CartSummary, unavailableItems?: string[] }

// [RA] List the user's delivery and pickup orders, newest first, with restaurant, items and status. Use to find a past order to reorder or to answer 'what did I order from X?'. For live courier status use track_order.
list_orders(query?: string, limit?: integer, cursor?: string) => { orders: FoodOrderSummary[], nextCursor?: string }

// [RA] Live status of a delivery or pickup order: preparation stage, courier and estimated arrival or ready time. Omit orderId to track the user's current active order.
track_order(orderId?: string) => { orderId: string, restaurantName?: string, orderStatus: "OrderProcessing"|"OrderInTransit"|"OrderPickupAvailable"|"OrderDelivered"|"OrderCancelled"|"OrderProblem", statusDetail?: string, estimatedArrival?: string, courier?: { name?: string, vehicle?: string }, trackingUrl?: string }

// [W] Start checkout for the food cart and open the checkout page so the user can review address, tip and payment. Use deliveryMethod 'pickup' for pickup orders. Returns totals, delivery estimate and checkoutId. Does not charge the user. (shared: commerce#begin_checkout)
begin_checkout(promoCode?: string, deliveryMethod?: "standard"|"express"|"pickup") => { checkoutId: string, subtotal?: number, shippingPrice?: number, tax?: number, totalPrice: number, priceCurrency: string, deliveryEstimate?: string, promoApplied?: boolean, savedPaymentAvailable?: boolean, checkoutUrl: string }

// [WCA] Place the food order from a started checkout using the user's saved payment and address. Only call when the user explicitly asked to order; the browser will ask the user to confirm. (shared: commerce#place_order)
place_order(checkoutId: string) => { orderId: string, orderNumber: string, orderStatus: "OrderProcessing"|"OrderPaymentDue"|"OrderProblem", totalPrice?: number, priceCurrency?: string, expectedArrivalUntil?: string }

// [RA] List the user's table reservations (reservationType FoodEstablishmentReservation), soonest first, with status, time and whether they can still be cancelled. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type RestaurantSummary = { restaurantId: string, name: string, servesCuisine?: string[], priceRange?: string, ratingValue?: number, reviewCount?: integer, addressLocality?: string, distanceMiles?: number, openNow?: boolean, acceptsReservations?: boolean, deliveryFee?: number, deliveryMinutes?: integer, availableSlots?: { slotId: string, startTime: string, seatingType?: string }[], matchingItems?: MenuItem[], url?: string }
type MenuItem = { menuItemId: string, name: string, price: number, priceCurrency?: string, options?: Record<string, string[]>, requiredOptions?: string[], suitableForDiet?: string[] }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type CartSummary = { restaurantId?: string, restaurantName?: string, itemCount: integer, subtotal: number, priceCurrency: string, items: { lineItemId: string, menuItemId: string, name: string, options?: Record<string, string>, quantity: integer, price: number }[] }
type FoodOrderSummary = { orderId: string, orderDate: string, orderStatus: "OrderProcessing"|"OrderInTransit"|"OrderPickupAvailable"|"OrderDelivered"|"OrderCancelled"|"OrderProblem", restaurantId?: string, restaurantName: string, fulfillment?: "delivery"|"pickup", totalPrice?: number, priceCurrency?: string, items: { menuItemId?: string, name: string, quantity?: integer }[] }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find and book a table** (high, 2 calls): `search_restaurants({ query: $user.query, location: $user.location, date: $user.date, time: $user.time, partySize: $user.partySize })` → `reserve_table({ slotId: $steps.0.items.0.availableSlots.0.slotId, partySize: $user.partySize })`
- **Order a dish for delivery (to checkout)** (high, 3 calls): `search_restaurants({ query: $user.query, fulfillment: "delivery" })` → `add_to_cart({ menuItemId: $steps.0.items.0.matchingItems.0.menuItemId, options: $user.options })` → `begin_checkout()`
- **Browse a restaurant's menu, hours or reviews** (high, 2 calls): `search_restaurants({ query: $user.query })` → `get_restaurant({ restaurantId: $steps.0.items.0.restaurantId })`
- **Reorder a previous order and place it** (medium, 4 calls): `list_orders({ query: $user.query })` → `add_order_to_cart({ orderId: $steps.0.orders.0.orderId })` → `begin_checkout()` → `place_order({ checkoutId: $steps.2.checkoutId })`
- **Where is my food?** (high, 1 call): `track_order()`
- **Cancel a table reservation** (medium, 2 calls): `list_reservations({ reservationType: "FoodEstablishmentReservation", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
