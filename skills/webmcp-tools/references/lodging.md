# Lodging (`lodging`)

Hotels, vacation rentals and hostels: find a place to stay, reserve it, and manage the reservation afterwards. When dates are given, search results carry bookable offers (offerId, total price, cancellation terms), so reserving is two calls with no detail fetch.

Examples: booking.com, airbnb.com, expedia.com, marriott.com, tripadvisor.com. Schema.org: LodgingBusiness, Accommodation, Offer, LodgingReservation, Review, Message.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search hotels, rentals and hostels by location with optional dates, guests and filters. With dates, each result includes its best bookable offers (offerId, all-in totalPrice, cancellation terms) so reserve_lodging can be called directly.
search_lodging(location: string, checkinTime?: string, checkoutTime?: string, numAdults?: integer, numChildren?: integer, numberOfRooms?: integer, maxPrice?: number, freeCancellation?: boolean, lodgingType?: "Hotel"|"VacationRental"|"Hostel"|"BedAndBreakfast"|"Resort"|"Motel"|"Campground", amenityFeature?: string[], minRating?: number, sort?: "recommended"|"price_asc"|"rating"|"distance", limit?: integer, cursor?: string) => { items: LodgingSummary[], nextCursor?: string }

// [RU] Full details for one lodging: description, amenities, check-in/out times, house rules, all offers for the given dates, and recent guest reviews. Use when the user asks about details or options not in search results, or when a lodging page is open.
get_lodging(lodgingId: string, checkinTime?: string, checkoutTime?: string, numAdults?: integer, numChildren?: integer, include?: ("description"|"amenities"|"offers"|"policies"|"reviews")[]) => { lodging: LodgingSummary, description?: string, address?: PostalAddress, amenityFeature?: string[], checkinTime?: string, checkoutTime?: string, policies?: string, reviews?: { ratingValue?: number, reviewBody?: string, datePublished?: string }[] }

// [WCA] Reserve an offer from search_lodging or get_lodging for the signed-in user, guaranteed with their saved payment method. Only call when the user explicitly asked to book. Instant-book returns ReservationConfirmed; request-to-book stays return ReservationPending until the host accepts.
reserve_lodging(offerId: string, guestName?: string, specialRequests?: string) => { reservation: ReservationSummary, confirmationNumber?: string }

// [WA] Save a lodging to the user's wishlist or favorites for later. Private and reversible; does not reserve anything.
save_lodging(lodgingId: string, listName?: string) => { lodgingId: string, listName?: string, saved: boolean }

// [WCA] Change the dates or guest count of an existing lodging reservation (reservationId from list_reservations). Returns the updated reservation and any price difference charged or refunded. Only call when the user asked to make the change.
update_reservation(reservationId: string, checkinTime?: string, checkoutTime?: string, numAdults?: integer, numChildren?: integer) => { reservation: ReservationSummary, priceDifference?: PriceSpecification }

// [WCA] Send a message to the host or property about an existing reservation (arrival time, questions, requests). Only call when the user asked to send it; the text is delivered to a third party.
send_message(reservationId: string, text: string) => { conversationId: string, messageId: string, dateSent?: string }

// [RA] List the signed-in user's reservations (stays, tables, flights, tickets, rentals), soonest first. Each item includes status, times, price and whether it can still be cancelled for free. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [RA] Full details of one reservation by id or confirmation number: guests, address, policies, check-in instructions and modification options. (shared: common#get_reservation)
get_reservation(reservationId: string) => { reservation: ReservationSummary, underName?: string, address?: PostalAddress, cancellationPolicy?: string, instructions?: string, modifiable?: boolean }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type LodgingSummary = { lodgingId: string, name: string, lodgingType: "Hotel"|"VacationRental"|"Hostel"|"BedAndBreakfast"|"Resort"|"Motel"|"Campground", starRating?: number, ratingValue?: number, reviewCount?: integer, addressLocality?: string, url?: string, offers?: LodgingOffer[] }
type LodgingOffer = { offerId: string, name: string, totalPrice: number, priceCurrency: string, refundable?: boolean, freeCancellationUntil?: string, breakfastIncluded?: boolean }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find and reserve a place to stay** (high, 2 calls): `search_lodging({ location: $user.location, checkinTime: $user.checkinTime, checkoutTime: $user.checkoutTime, numAdults: $user.numAdults })` → `reserve_lodging({ offerId: $steps.0.items.0.offers.0.offerId })`
- **Check a lodging's amenities, rules or reviews** (high, 2 calls): `search_lodging({ location: $user.location })` → `get_lodging({ lodgingId: $steps.0.items.0.lodgingId, include: ["amenities","policies","reviews"] })`
- **Pick a room at the lodging on screen and reserve it** (medium, 2 calls): `get_lodging({ lodgingId: $user.lodgingId, checkinTime: $user.checkinTime, checkoutTime: $user.checkoutTime, include: ["offers"] })` → `reserve_lodging({ offerId: $steps.0.lodging.offers.1.offerId })`
- **Save a place to a wishlist** (medium, 2 calls): `search_lodging({ location: $user.location })` → `save_lodging({ lodgingId: $steps.0.items.1.lodgingId })`
- **See my upcoming stays** (high, 1 call): `list_reservations({ timeframe: "upcoming", reservationType: "LodgingReservation" })`
- **Change the dates of a stay** (medium, 2 calls): `list_reservations({ reservationType: "LodgingReservation", query: $user.query })` → `update_reservation({ reservationId: $steps.0.reservations.0.reservationId, checkoutTime: $user.checkoutTime })`
- **Cancel a stay** (medium, 2 calls): `list_reservations({ reservationType: "LodgingReservation", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
- **Tell the host something about my stay** (medium, 2 calls): `list_reservations({ reservationType: "LodgingReservation", query: $user.query })` → `send_message({ reservationId: $steps.0.reservations.0.reservationId, text: $user.text })`
- **Get check-in instructions by confirmation number** (low, 1 call): `get_reservation({ reservationId: $user.reservationId })`
