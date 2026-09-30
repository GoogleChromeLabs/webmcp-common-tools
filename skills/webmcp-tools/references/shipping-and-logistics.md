# Shipping & Logistics (`shipping-and-logistics`)

Parcel carriers and postal services: track deliveries, compare rates, buy labels, schedule pickups, find drop-off locations and manage or report problems with incoming deliveries. Tracking auto-detects the carrier from the tracking number and returns the deliveryId plus the change options available, and label purchase can schedule a pickup inline.

Examples: usps.com, ups.com, fedex.com. Schema.org: ParcelDelivery, DeliveryEvent, Offer, PostalAddress, Place, PostOffice.

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Track any package by tracking number (carrier auto-detected; works without sign-in). Returns status, ETA, scan history, deliveryId and which changes (hold, redirect, reschedule) are available, so update_delivery or report_delivery_issue can follow directly.
track_delivery(trackingNumber: string) => { delivery: DeliverySummary, events?: { date?: string, location?: string, status?: string }[], availableChanges?: ("hold_at_location"|"redirect"|"reschedule"|"delivery_instructions")[] }

// [RA] List packages linked to the signed-in user's address or account (incoming or sent), soonest first, with status and ETA. Answers 'what's arriving today' in one call and gives deliveryIds for update_delivery or report_delivery_issue.
list_deliveries(direction?: "incoming"|"outgoing", deliveryStatus?: "active"|"delivered"|"problem"|"all", query?: string, limit?: integer) => { deliveries: DeliverySummary[] }

// [R] Quote prices and delivery dates for sending a package, one rate per service level. Each rate has a rateId that create_shipping_label accepts directly.
get_shipping_rates(originPostalCode: string, destinationPostalCode: string, destinationCountry?: string, weight: number, weightUnit?: "lb"|"oz"|"kg", dimensions?: { length?: number, width?: number, height?: number, unit?: "in"|"cm" }, shipDate?: string, serviceLevel?: "economy"|"ground"|"two_day"|"overnight") => { rates: { rateId: string, serviceName: string, price: number, priceCurrency: string, transitDays?: integer, expectedArrivalUntil?: string, guaranteed?: boolean }[] }

// [WCA] Buy postage for a quoted rate and create the label, charging the user's saved payment method. Optionally schedules a carrier pickup in the same call. Only call when the user explicitly asked to buy/ship; the browser will confirm.
create_shipping_label(rateId: string, recipient: { name: string, streetAddress: string, addressLocality: string, addressRegion?: string, postalCode: string, addressCountry?: string }, senderAddressId?: string, paymentMethodId?: string, declaredValue?: number, signatureRequired?: boolean, pickupDate?: string) => { delivery: DeliverySummary, totalPrice: number, priceCurrency: string, labelUrl: string, pickupId?: string }

// [WCA] Schedule a carrier pickup of already-labeled packages from the user's address. Returns the confirmation and pickup window. Use create_shipping_label's pickupDate instead when buying a new label.
schedule_pickup(pickupDate: string, packageCount: integer, deliveryIds?: string[], pickupSpot?: string, addressId?: string) => { pickupId: string, confirmationNumber: string, pickupDate: string, window?: string, price?: number, priceCurrency?: string }

// [WCA] Change an in-transit incoming delivery: hold at a carrier location, redirect to another address, reschedule, or add delivery instructions. Use a change listed in availableChanges from track_delivery. Some changes carry a fee.
update_delivery(deliveryId: string, change: "hold_at_location"|"redirect"|"reschedule"|"delivery_instructions", locationId?: string, newAddress?: PostalAddress, deliveryDate?: string, instructions?: string) => { delivery: DeliverySummary, fee?: PriceSpecification, holdLocation?: string }

// [R] Find nearby carrier locations (post offices, stores, drop boxes, lockers) with hours, today's last pickup time and services. Returns locationId for update_delivery hold_at_location.
search_drop_off_locations(location: string, locationType?: "post_office"|"retail_store"|"drop_box"|"locker", service?: "drop_off"|"hold_for_pickup"|"passport"|"po_box"|"packing", openNow?: boolean, limit?: integer) => { locations: { locationId: string, name: string, locationType?: string, address: string, distance?: string, openNow?: boolean, hoursToday?: string, lastPickupTime?: string }[] }

// [WCA] File a missing, damaged or wrong-address report (or insurance claim) for a delivery. Returns a case id and next steps. Only call when the user asks to report or claim.
report_delivery_issue(deliveryId: string, issueType: "not_received"|"damaged"|"missing_contents"|"delayed"|"wrong_address", details?: string, fileClaim?: boolean) => { caseId: string, status: "submitted"|"under_review"|"resolved", nextSteps?: string, responseBy?: string }

```

## Entities

```ts
type DeliverySummary = { deliveryId: string, trackingNumber: string, carrier?: string, deliveryStatus: "OrderProcessing"|"OrderInTransit"|"OrderPickupAvailable"|"OrderDelivered"|"OrderProblem"|"OrderReturned", statusDetail?: string, expectedArrivalUntil?: string, sender?: string, destination?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Track a package by tracking number** (high, 1 call): `track_delivery({ trackingNumber: $user.trackingNumber })`
- **What's arriving today?** (high, 1 call): `list_deliveries({ direction: "incoming" })`
- **How much to ship a package?** (high, 1 call): `get_shipping_rates({ originPostalCode: $user.originPostalCode, destinationPostalCode: $user.destinationPostalCode, weight: $user.weight })`
- **Buy a label and ship a package (optionally with pickup)** (medium, 2 calls): `get_shipping_rates({ originPostalCode: $user.originPostalCode, destinationPostalCode: $user.destinationPostalCode, weight: $user.weight })` → `create_shipping_label({ rateId: $steps.0.rates.0.rateId, recipient: $user.recipient })`
- **Schedule a pickup for labeled packages** (medium, 1 call): `schedule_pickup({ pickupDate: $user.pickupDate, packageCount: $user.packageCount })`
- **Hold a package at a location or redirect it** (medium, 2 calls): `track_delivery({ trackingNumber: $user.trackingNumber })` → `update_delivery({ deliveryId: $steps.0.delivery.deliveryId, change: $user.change })`
- **Find a nearby post office or drop-off point** (medium, 1 call): `search_drop_off_locations({ location: $user.location })`
- **Report a package marked delivered but not received** (medium, 2 calls): `list_deliveries({ direction: "incoming", deliveryStatus: "delivered", query: $user.query })` → `report_delivery_issue({ deliveryId: $steps.0.deliveries.0.deliveryId, issueType: $user.issueType })`
