# Real Estate (`real-estate`)

Homes for sale and rent: search listings, research one, save it, get alerts, book tours, contact the agent, and estimate home value and mortgage payments. Search results carry price, beds, baths, size and address, so a tour or agent contact follows a single search; tours are Reservations managed with the shared common tools.

Examples: zillow.com, realtor.com, redfin.com, craigslist.org. Schema.org: RealEstateListing, Residence, Accommodation, RealEstateAgent, Reservation, MortgageLoan, PostalAddress.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search homes for sale, for rent or recently sold in a location, with optional price, bed/bath, home type and size filters. Each result has listingId, price, beds, baths, floorSize and address — enough to schedule_tour or contact_agent directly.
search_listings(location: string, listingStatus?: "for_sale"|"for_rent"|"sold", minPrice?: number, maxPrice?: number, minBedrooms?: integer, minBathrooms?: number, homeType?: ("house"|"condo"|"townhouse"|"apartment"|"multi_family"|"land"|"manufactured")[], minFloorSize?: number, petsAllowed?: boolean, sort?: "relevance"|"newest"|"price_asc"|"price_desc", limit?: integer, cursor?: string) => { items: ListingSummary[], totalResults?: integer, nextCursor?: string }

// [RU] Full details for one listing: description, facts (year built, lot, HOA, taxes), price history, nearby schools, estimated value, listing agent, open houses and available tour times. Use when the user asks about details not in search results.
get_listing(listingId: string) => { listing: ListingSummary, description?: string, yearBuilt?: integer, lotSize?: number, hoaFee?: number, annualPropertyTax?: number, estimatedValue?: number, priceHistory?: { date?: string, event?: string, price?: number }[], schools?: { name?: string, ratingValue?: number, distanceMiles?: number }[], agent?: { name?: string, organization?: string }, openHouses?: { startTime?: string, endTime?: string }[], tourTimes?: string[] }

// [WA] Save (favorite) a listing to the user's saved homes so they get price and status updates, or unsave it with saved=false.
save_listing(listingId: string, saved?: boolean) => { listingId: string, saved: boolean }

// [WA] Save a home search so the user is notified about new listings and price drops matching it. Takes the same core filters as search_listings.
create_listing_alert(location: string, listingStatus?: "for_sale"|"for_rent", minPrice?: number, maxPrice?: number, minBedrooms?: integer, homeType?: ("house"|"condo"|"townhouse"|"apartment"|"multi_family"|"land"|"manufactured")[], frequency?: "instant"|"daily"|"weekly") => { alertId: string, name?: string, frequency?: string, matchingCount?: integer }

// [WCA] Book an in-person or video tour of a listing at the user's preferred time (tourTimes from get_listing, if known), sharing their saved contact details with the agent. Returns a reservationId manageable with list_reservations / cancel_reservation.
schedule_tour(listingId: string, startTime: string, tourType?: "in_person"|"video", note?: string) => { reservationId: string, reservationStatus: "ReservationConfirmed"|"ReservationPending", startTime: string, agentName?: string }

// [WCA] Send the user's question and saved contact details to the listing agent, landlord or property manager for a listing. This shares personal information with a third party, so only call when the user asked to reach out.
contact_agent(listingId: string, message: string, moveInDate?: string) => { sent: boolean, agentName?: string, expectedResponse?: string }

// [R] Automated estimate of a home's market value and rent for any address (listed or not), with range, last sale and recent comparable sales (listingIds).
get_home_valuation(address: string) => { address?: PostalAddress, estimatedValue: number, valueRangeLow?: number, valueRangeHigh?: number, rentEstimate?: number, priceCurrency: string, lastSoldPrice?: number, lastSoldDate?: string, comparableSales?: { listingId?: string, streetAddress?: string, price?: number, soldDate?: string }[] }

// [R] Estimate the monthly payment (principal & interest, taxes, insurance, HOA, PMI) for a listing or a home price, using current rates unless interestRate is given.
get_mortgage_estimate(listingId?: string, homePrice?: number, downPaymentPercent?: number, loanTermYears?: 10|15|20|30, interestRate?: number) => { monthlyPayment: number, principalAndInterest?: number, propertyTax?: number, homeInsurance?: number, hoaFee?: number, mortgageInsurance?: number, loanAmount: number, interestRate: number, priceCurrency: string }

// [RA] List the user's upcoming home tours (and other reservations) with status and times. Supplies reservationId for cancel_reservation. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type ListingSummary = { listingId: string, address: PostalAddress, price: number, priceCurrency: string, listingStatus: "for_sale"|"for_rent"|"pending"|"sold", homeType?: "house"|"condo"|"townhouse"|"apartment"|"multi_family"|"land"|"manufactured", numberOfBedrooms?: number, numberOfBathroomsTotal?: number, floorSize?: number, datePosted?: string, image?: string, url?: string }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find homes for sale or rent matching criteria** (high, 1 call): `search_listings({ location: $user.location, maxPrice: $user.maxPrice, minBedrooms: $user.minBedrooms })`
- **Look into a home's history, schools or HOA** (high, 2 calls): `search_listings({ location: $user.location })` → `get_listing({ listingId: $steps.0.items.0.listingId })`
- **Book a tour of a home** (high, 2 calls): `search_listings({ location: $user.location })` → `schedule_tour({ listingId: $steps.0.items.0.listingId, startTime: $user.startTime })`
- **Ask the agent or landlord about the home on screen** (medium, 1 call): `contact_agent({ listingId: $user.listingId, message: $user.message })`
- **Save the home on screen** (medium, 1 call): `save_listing({ listingId: $user.listingId })`
- **Get alerts for new homes matching a search** (medium, 1 call): `create_listing_alert({ location: $user.location, maxPrice: $user.maxPrice, minBedrooms: $user.minBedrooms })`
- **What is my home worth?** (high, 1 call): `get_home_valuation({ address: $user.address })`
- **Estimate the monthly payment for a home** (medium, 1 call): `get_mortgage_estimate({ listingId: $user.listingId, downPaymentPercent: $user.downPaymentPercent })`
- **Cancel an upcoming home tour** (low, 2 calls): `list_reservations({ timeframe: "upcoming", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
