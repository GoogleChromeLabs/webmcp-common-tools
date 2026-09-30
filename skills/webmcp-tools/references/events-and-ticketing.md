# Events & Ticketing (`events-and-ticketing`)

Concerts, sports, theater and community events: discover events, buy tickets or RSVP, and manage or transfer tickets afterwards. Passing quantity to search_events returns the best all-in ticket offers per event, so buying is two calls; get_ticket_offers is only needed to pick specific sections.

Examples: ticketmaster.com, eventbrite.com, stubhub.com, fandango.com, facebook.com. Schema.org: Event, Offer, Ticket, Seat, EventReservation, Place.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search events by keyword (performer, team, show), location, dates or category. Results carry eventId, start time, venue, eventStatus and lowest price; pass quantity to also get the cheapest all-in ticket offers (offerId) per event, so reserve_tickets can be called directly.
search_events(query?: string, location?: string, startDate?: string, endDate?: string, category?: "music"|"sports"|"theater"|"comedy"|"family"|"arts"|"film"|"community"|"business", maxPrice?: number, isAccessibleForFree?: boolean, quantity?: integer, sort?: "relevance"|"date"|"price_asc", limit?: integer, cursor?: string) => { events: EventSummary[], nextCursor?: string }

// [RU] Full details for one event: organizer description, performers/lineup, door time, age restrictions, venue address and bag/refund policies. Use for questions search results don't answer.
get_event(eventId: string) => { event: EventSummary, description?: string, performers?: string[], doorTime?: string, typicalAgeRange?: string, address?: PostalAddress, organizer?: string, policies?: string }

// [R] List available tickets for an event for a quantity, filterable by section and price, with seat locations and all-in prices. Use when the user cares where they sit; each offerId can be passed to reserve_tickets.
get_ticket_offers(eventId: string, quantity?: integer, section?: string, maxPrice?: number, sort?: "price_asc"|"best_seats", limit?: integer) => { eventId: string, offers: TicketOffer[], seatMapUrl?: string }

// [WCA] Purchase a ticket offer with the user's saved payment method; tickets are delivered to the account. Only call when the user explicitly asked to buy. Most ticket sales are final.
reserve_tickets(offerId: string, quantity?: integer) => { reservation: ReservationSummary, confirmationNumber?: string, ticketDelivery?: string }

// [WCA] RSVP or register for a free event (going or interested). Returns the EventReservation when going. To withdraw an RSVP, use cancel_reservation.
rsvp_event(eventId: string, rsvpResponse?: "RsvpResponseYes"|"RsvpResponseMaybe", quantity?: integer) => { eventId: string, rsvpResponse: string, reservation?: ReservationSummary }

// [WCA] Transfer tickets from one of the user's EventReservations to another person by email; the recipient must accept. Only call when the user explicitly asked to send them.
send_tickets(reservationId: string, recipientEmail: string, quantity?: integer) => { transferId: string, transferStatus: "pending"|"accepted", recipientEmail?: string, quantity?: integer }

// [RA] List the signed-in user's reservations (stays, tables, flights, tickets, rentals), soonest first. Each item includes status, times, price and whether it can still be cancelled for free. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type EventSummary = { eventId: string, name: string, startDate: string, venueName?: string, addressLocality?: string, eventStatus: "EventScheduled"|"EventRescheduled"|"EventPostponed"|"EventCancelled"|"EventMovedOnline", availability?: "InStock"|"LimitedAvailability"|"SoldOut", isAccessibleForFree?: boolean, lowPrice?: number, priceCurrency?: string, offers?: TicketOffer[], url?: string }
type TicketOffer = { offerId: string, name?: string, seatSection?: string, seatRow?: string, seats?: string, price: number, totalPrice: number, priceCurrency: string, resale?: boolean }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find an event and buy tickets** (high, 2 calls): `search_events({ query: $user.query, quantity: $user.quantity })` → `reserve_tickets({ offerId: $steps.0.events.0.offers.0.offerId })`
- **Compare seats and prices for an event** (high, 2 calls): `search_events({ query: $user.query })` → `get_ticket_offers({ eventId: $steps.0.events.0.eventId, quantity: $user.quantity, section: $user.section })`
- **Pick seats for the event on screen and buy** (medium, 2 calls): `get_ticket_offers({ eventId: $user.eventId, quantity: $user.quantity, section: $user.section })` → `reserve_tickets({ offerId: $steps.0.offers.0.offerId })`
- **What's on near me?** (high, 1 call): `search_events({ location: $user.location, startDate: $user.startDate, endDate: $user.endDate, category: $user.category })`
- **Check door time, lineup or policies for an event** (medium, 2 calls): `search_events({ query: $user.query })` → `get_event({ eventId: $steps.0.events.0.eventId })`
- **RSVP to a free event** (medium, 2 calls): `search_events({ query: $user.query, isAccessibleForFree: true })` → `rsvp_event({ eventId: $steps.0.events.0.eventId })`
- **See my upcoming tickets** (high, 1 call): `list_reservations({ timeframe: "upcoming", reservationType: "EventReservation" })`
- **Send tickets to a friend** (medium, 2 calls): `list_reservations({ reservationType: "EventReservation", query: $user.query })` → `send_tickets({ reservationId: $steps.0.reservations.0.reservationId, recipientEmail: $user.recipientEmail })`
- **Withdraw an RSVP or cancel refundable tickets** (low, 2 calls): `list_reservations({ reservationType: "EventReservation", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
