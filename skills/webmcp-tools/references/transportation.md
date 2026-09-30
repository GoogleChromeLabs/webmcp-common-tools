# Transportation (`transportation`)

Flights, ride-hailing and rental cars: search and reserve, check in, check flight status, request and track rides, and manage trips via the shared reservation tools. Every search returns priced, bookable options with ids (flightOfferId, rideOptionId, carOfferId), so each booking is two calls.

Examples: united.com, delta.com, expedia.com, booking.com, uber.com. Schema.org: Flight, FlightReservation, Airport, Offer, TaxiService, TaxiReservation, Car, RentalCarReservation.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search flight offers for a route and date (add returnDate for round trips). Each offer carries flightOfferId, all-in totalPrice, segments with times, and fare conditions (refundable, changeable, bags), so reserve_flight can be called directly.
search_flights(departureAirport: string, arrivalAirport: string, departureDate: string, returnDate?: string, numAdults?: integer, numChildren?: integer, cabinClass?: "economy"|"premium_economy"|"business"|"first", maxStops?: integer, maxPrice?: number, sort?: "best"|"price_asc"|"duration"|"departure_time", limit?: integer) => { offers: FlightOffer[] }

// [WCA] Book a flight offer for the signed-in user (and companions saved in their traveler profiles), paying with the saved payment method. Only call when the user explicitly asked to book. Returns the reservation and airline confirmation code.
reserve_flight(flightOfferId: string, passengerNames?: string[]) => { reservation: ReservationSummary, confirmationNumber: string }

// [WCA] Check in passengers on a flight reservation (opens ~24h before departure) and return boarding passes. Accepts the travel declarations on the user's behalf, so only call when the user asked to check in.
checkin_flight(reservationId: string, passengerNames?: string[]) => { reservationId: string, boardingPasses: { passengerName: string, flightNumber: string, seat?: string, boardingGroup?: string, boardingTime?: string, departureGate?: string, boardingPassUrl?: string }[] }

// [R] Live status of a flight by flight number and date: on time/delayed/cancelled, estimated times, terminals, gates and baggage claim. No sign-in or reservation needed.
get_flight_status(flightNumber: string, departureDate?: string) => { flightNumber: string, flightStatus: "scheduled"|"on_time"|"delayed"|"boarding"|"departed"|"landed"|"cancelled"|"diverted", departureAirport: string, departureTime?: string, estimatedDepartureTime?: string, departureTerminal?: string, departureGate?: string, arrivalAirport: string, arrivalTime?: string, estimatedArrivalTime?: string, arrivalTerminal?: string, arrivalGate?: string, baggageClaim?: string }

// [R] Price and pickup ETA for each ride option (standard, XL, premium...) between two places, now or at a scheduled pickupTime. Each option has a rideOptionId that request_ride books directly.
get_ride_estimates(pickupLocation: string, dropoffLocation: string, pickupTime?: string) => { options: { rideOptionId: string, name: string, capacity?: integer, price: number, priceCurrency: string, priceIsEstimate?: boolean, pickupEtaMinutes?: integer, dropoffTime?: string }[] }

// [WCA] Request (or schedule) the ride option chosen from get_ride_estimates, charged to the saved payment method. Only call when the user explicitly asked for a ride. Returns a TaxiReservation; use track_ride to follow it.
request_ride(rideOptionId: string) => { reservation: ReservationSummary, pickupEtaMinutes?: integer }

// [RA] Live status of a ride: driver, vehicle and plate, pickup ETA and estimated drop-off. Omit reservationId to track the user's current ride.
track_ride(reservationId?: string) => { reservationId: string, rideStatus: "finding_driver"|"driver_assigned"|"arriving"|"arrived"|"in_progress"|"completed"|"cancelled", driverName?: string, vehicle?: { model?: string, color?: string, licensePlate?: string }, pickupEtaMinutes?: integer, dropoffTime?: string }

// [R] Search rental car offers for a pickup place and time window. Each offer carries carOfferId, vehicle class, all-in totalPrice and cancellation terms, so reserve_rental_car can be called directly.
search_rental_cars(pickupLocation: string, pickupTime: string, dropoffTime: string, dropoffLocation?: string, vehicleClass?: "economy"|"compact"|"midsize"|"fullsize"|"suv"|"minivan"|"luxury"|"convertible", maxPrice?: number, sort?: "recommended"|"price_asc", limit?: integer) => { offers: ({ carOfferId: string, vendor: string, vehicleClass: string, model?: string, vehicleSeatingCapacity?: integer, vehicleTransmission?: "automatic"|"manual", totalPrice: number, priceCurrency: string, freeCancellation?: boolean, pickupCounter?: string })[] }

// [WCA] Reserve a rental car offer from search_rental_cars for the signed-in user. Only call when the user explicitly asked to book. Returns the reservation and confirmation number.
reserve_rental_car(carOfferId: string, driverName?: string) => { reservation: ReservationSummary, confirmationNumber?: string }

// [RA] List the signed-in user's reservations (stays, tables, flights, tickets, rentals), soonest first. Each item includes status, times, price and whether it can still be cancelled for free. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [RA] Full details of one reservation by id or confirmation number: guests, address, policies, check-in instructions and modification options. (shared: common#get_reservation)
get_reservation(reservationId: string) => { reservation: ReservationSummary, underName?: string, address?: PostalAddress, cancellationPolicy?: string, instructions?: string, modifiable?: boolean }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type FlightOffer = { flightOfferId: string, totalPrice: number, priceCurrency: string, cabinClass?: "economy"|"premium_economy"|"business"|"first", fareName?: string, refundable?: boolean, changeable?: boolean, carryOnIncluded?: boolean, checkedBagsIncluded?: integer, itineraries: { duration?: string, stops: integer, segments: FlightSegment[] }[] }
type FlightSegment = { flightNumber: string, departureAirport: string, arrivalAirport: string, departureTime: string, arrivalTime: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find and book a flight** (high, 2 calls): `search_flights({ departureAirport: $user.departureAirport, arrivalAirport: $user.arrivalAirport, departureDate: $user.departureDate })` → `reserve_flight({ flightOfferId: $steps.0.offers.0.flightOfferId })`
- **Is my flight on time?** (high, 1 call): `get_flight_status({ flightNumber: $user.flightNumber })`
- **Check in for an upcoming flight** (high, 2 calls): `list_reservations({ timeframe: "upcoming", reservationType: "FlightReservation" })` → `checkin_flight({ reservationId: $steps.0.reservations.0.reservationId })`
- **Get a ride somewhere** (high, 2 calls): `get_ride_estimates({ pickupLocation: $user.pickupLocation, dropoffLocation: $user.dropoffLocation })` → `request_ride({ rideOptionId: $steps.0.options.0.rideOptionId })`
- **How much is a ride?** (medium, 1 call): `get_ride_estimates({ pickupLocation: $user.pickupLocation, dropoffLocation: $user.dropoffLocation })`
- **Where is my driver?** (medium, 1 call): `track_ride()`
- **Rent a car** (medium, 2 calls): `search_rental_cars({ pickupLocation: $user.pickupLocation, pickupTime: $user.pickupTime, dropoffTime: $user.dropoffTime })` → `reserve_rental_car({ carOfferId: $steps.0.offers.0.carOfferId })`
- **Cancel a rental car reservation** (medium, 2 calls): `list_reservations({ timeframe: "upcoming", reservationType: "RentalCarReservation" })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
- **Look up a trip by confirmation code** (medium, 1 call): `get_reservation({ reservationId: $user.reservationId })`
