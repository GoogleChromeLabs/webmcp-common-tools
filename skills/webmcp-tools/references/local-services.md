# Local Services (`local-services`)

Find and hire local businesses and service pros (plumbers, cleaners, salons, movers): search, read reviews, request quotes, book appointments and leave reviews. Search returns bookable slotIds when a date is given, and quote responses carry the pro's slots, so booking is two calls either way; appointments are managed with the shared reservation tools.

Examples: yelp.com, angi.com, thumbtack.com. Schema.org: LocalBusiness, Service, Offer, Review, Reservation.

Extensions: Appointment (Schema.org has no Appointment type; an appointment is a time-slot Reservation created via ScheduleAction (see naming.md). It is returned as a reservationId so common#list_reservations / cancel_reservation manage it.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Find local businesses and service pros by service or name near a location, with rating, price and open-now filters. Results carry rating, price, quote/booking support and, when date is given, bookable slots (slotId) for schedule_appointment.
search_local_businesses(query: string, location?: string, minRating?: number, priceRange?: "$"|"$$"|"$$$"|"$$$$", openNow?: boolean, date?: string, sort?: "relevance"|"rating"|"distance"|"review_count", limit?: integer, cursor?: string) => { items: LocalBusinessSummary[], nextCursor?: string }

// [RU] Full profile of one business: services with prices, hours, address, licensing/insurance, and recent customer reviews. Use when the user asks about reviews, hours or credentials not in search results.
get_local_business(businessId: string, include?: ("services"|"hours"|"credentials"|"reviews")[]) => { business: LocalBusinessSummary, address?: PostalAddress, openingHours?: string[], services?: { name?: string, price?: number, priceCurrency?: string }[], credentials?: { licensed?: boolean, insured?: boolean, yearsInBusiness?: integer }, reviews?: { ratingValue?: number, reviewBody?: string, datePublished?: string }[] }

// [WCA] Send the user's job details to service pros and ask for price quotes. Pass businessIds to target specific pros, or omit to let the site match pros. Sends the user's name and contact to third parties, so only call when the user asked. Responses arrive later via list_quotes.
request_quote(serviceType: string, description: string, location?: string, timeframe?: "urgent"|"within_week"|"within_month"|"flexible", businessIds?: string[]) => { quoteRequestId: string, sentTo: { businessId: string, name: string }[], expectedResponseTime?: string }

// [RUA] List quote requests the user sent and the pros' responses: price estimate, message and, when the pro books online, available slots (slotId) for schedule_appointment. Use to compare or hire a pro who replied.
list_quotes(quoteRequestId?: string, status?: "open"|"hired"|"closed"|"all", limit?: integer) => { quoteRequests: { quoteRequestId: string, serviceType: string, dateCreated?: string, quotes: object[] }[] }

// [WCA] Book a time slot with a business using a slotId from search_local_businesses or list_quotes. Uses the user's saved contact details and address. Only call when the user asked to book; returns a reservationId manageable with list_reservations / cancel_reservation.
schedule_appointment(slotId: string, serviceType?: string, notes?: string) => { reservationId: string, reservationStatus: "ReservationConfirmed"|"ReservationPending", businessName?: string, startTime: string, endTime?: string, cancellationPolicy?: string }

// [WCA] Publish a star rating and review of a business under the user's public profile. Only call when the user asked to post a review and supplied its substance; confirm the text with the user first.
write_review(businessId: string, ratingValue: integer, reviewBody: string) => { reviewId: string, status: "published"|"pending_moderation", url?: string }

// [RA] List the user's upcoming or past appointments with local businesses, soonest first, with status, time and whether they can still be cancelled. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type LocalBusinessSummary = { businessId: string, name: string, category?: string, ratingValue: number, reviewCount?: integer, priceRange?: string, addressLocality?: string, distanceMiles?: number, openNow?: boolean, telephone?: string, acceptsQuoteRequests?: boolean, acceptsOnlineBooking?: boolean, availableSlots?: TimeSlot[], url?: string }
type TimeSlot = { slotId: string, startTime: string, endTime?: string }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find a well-rated business nearby** (high, 1 call): `search_local_businesses({ query: $user.query, location: $user.location, openNow: true })`
- **Read a business's reviews, hours or credentials** (high, 2 calls): `search_local_businesses({ query: $user.query })` → `get_local_business({ businessId: $steps.0.items.0.businessId })`
- **Describe a job and get quotes from pros** (high, 1 call): `request_quote({ serviceType: $user.serviceType, description: $user.description, location: $user.location })`
- **Book an appointment with a local business** (medium, 2 calls): `search_local_businesses({ query: $user.query, location: $user.location, date: $user.date })` → `schedule_appointment({ slotId: $steps.0.items.0.availableSlots.0.slotId })`
- **Compare quotes and book the chosen pro** (medium, 2 calls): `list_quotes()` → `schedule_appointment({ slotId: $steps.0.quoteRequests.0.quotes.0.availableSlots.0.slotId })`
- **Review a business** (medium, 2 calls): `search_local_businesses({ query: $user.query })` → `write_review({ businessId: $steps.0.items.0.businessId, ratingValue: $user.ratingValue, reviewBody: $user.reviewBody })`
- **Cancel an upcoming appointment** (medium, 2 calls): `list_reservations({ timeframe: "upcoming", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
