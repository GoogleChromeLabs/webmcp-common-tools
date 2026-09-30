# Health & Pharmacy (`health`)

Find and book care (physicians, pharmacy vaccinations), look up conditions and drugs, and manage prescription refills. Physician and pharmacy searches return bookable slotIds when a date is given, so booking is two calls; info tools fold detail into one call and are informational, not medical advice. No tool accepts insurance member IDs or other government/health identifiers — saved profile data is used instead.

Examples: webmd.com, mayoclinic.org, cvs.com, zocdoc.com. Schema.org: Physician, MedicalClinic, MedicalCondition, Drug, Pharmacy, HealthInsurancePlan, Reservation.

Extensions: Appointment (Schema.org has no Appointment type; an appointment is a time-slot Reservation created via ScheduleAction (see naming.md). It is returned as a reservationId so common#list_reservations / cancel_reservation manage it.); Prescription (Schema.org models drugs (Drug, DrugPrescriptionStatus) but has no type for a patient's dispensable prescription with refills.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Find doctors and other providers by specialty, reason for visit or name near a location, filtered by insurance plan, new-patient acceptance and video visits. Each result lists open appointment slots (slotId) from startDate for schedule_appointment.
search_physicians(query?: string, medicalSpecialty?: string, location?: string, insurancePlan?: string, isAcceptingNewPatients?: boolean, telehealth?: boolean, startDate?: string, endDate?: string, sort?: "relevance"|"soonest"|"distance"|"rating", limit?: integer, cursor?: string) => { items: PhysicianSummary[], nextCursor?: string }

// [RU] Full profile of one provider: bio, education, languages, accepted insurance, office locations, patient reviews and upcoming open slots. Use when the user asks about a doctor beyond search results.
get_physician(physicianId: string, include?: ("bio"|"insurance"|"locations"|"reviews"|"availability")[]) => { physician: PhysicianSummary, bio?: string, education?: string[], knowsLanguage?: string[], acceptedInsurance?: string[], locations?: PostalAddress[], reviews?: { ratingValue?: number, reviewBody?: string, datePublished?: string }[] }

// [WCA] Book a slotId from search_physicians, get_physician or search_pharmacies (e.g. vaccinations). Uses the insurance and contact details saved in the user's profile. Only call when the user asked to book; returns a reservationId manageable with list_reservations / cancel_reservation.
schedule_appointment(slotId: string, reasonForVisit?: string, isNewPatient?: boolean) => { reservationId: string, reservationStatus: "ReservationConfirmed"|"ReservationPending", providerName?: string, startTime: string, address?: PostalAddress, telehealthUrl?: string, instructions?: string }

// [R] Find pharmacy locations near a location with hours and open-now status. Pass service (e.g. 'Flu shot') and startDate to get bookable slots (slotId) for schedule_appointment; pharmacyId can also set a refill pickup store.
search_pharmacies(location?: string, service?: string, startDate?: string, openNow?: boolean, limit?: integer) => { items: { pharmacyId: string, name: string, address?: PostalAddress, distanceMiles?: number, openNow?: boolean, openingHours?: string[], telephone?: string, availableSlots?: TimeSlot[] }[] }

// [RA] List the signed-in user's prescriptions with refills remaining, whether a refill is allowed now, current fill status (e.g. ready for pickup) and pharmacy. Answers 'is my prescription ready?' and supplies prescriptionId for request_refill.
list_prescriptions(query?: string, refillableOnly?: boolean, limit?: integer) => { prescriptions: ({ prescriptionId: string, drugName: string, strength?: string, rxNumberMasked?: string, refillsRemaining?: integer, refillableNow: boolean, nextRefillDate?: string, fillStatus?: "none"|"in_progress"|"ready_for_pickup"|"shipped"|"awaiting_prescriber", prescriber?: string, pharmacy?: object })[] }

// [WCA] Submit a refill for one prescription (prescriptionId from list_prescriptions) for pickup or delivery. Defaults to the prescription's current pharmacy; pass pharmacyId to pick up elsewhere. Only call when the user asked to refill; returns status and estimated ready time.
request_refill(prescriptionId: string, pharmacyId?: string, fulfillment?: "pickup"|"delivery") => { refillRequestId: string, prescriptionId: string, refillStatus: "submitted"|"awaiting_prescriber"|"ready_for_pickup"|"rejected", estimatedReadyTime?: string, pharmacyName?: string, copay?: PriceSpecification }

// [R] Look up medical conditions by name or by symptoms. Each result includes a plain-language summary, common symptoms, treatments and the relevant specialty (usable as medicalSpecialty in search_physicians). Informational only, not medical advice.
search_medical_conditions(query: string, limit?: integer) => { conditions: { name: string, alternateName?: string[], description: string, signOrSymptom?: string[], possibleTreatment?: string[], relevantSpecialty?: string, seekCareUrgentlyIf?: string[], url: string }[] }

// [R] Drug information by brand or generic name: uses, dosage forms, side effects, warnings and prescription status. Pass interactingDrug to check interactions with other medicines in the same call. Informational only, not medical advice.
get_drug(name: string, interactingDrug?: string[]) => { name: string, nonProprietaryName?: string, drugClass?: string, prescriptionStatus?: "OTC"|"PrescriptionOnly", indication?: string[], dosageForm?: string[], adverseOutcome?: string[], seriousAdverseOutcome?: string[], warning?: string[], interactions?: ({ interactingDrug?: string, severity?: "none"|"minor"|"moderate"|"major", description?: string })[], url: string }

// [RA] List the user's upcoming or past appointments (doctor visits, vaccinations), soonest first, with status, time and whether they can still be cancelled. (shared: common#list_reservations)
list_reservations(timeframe?: "upcoming"|"past"|"all", reservationType?: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", query?: string, limit?: integer) => { reservations: ReservationSummary[] }

// [WCA] Cancel a reservation. Returns the new status and any refund. The browser should confirm with the user before this runs. (shared: common#cancel_reservation)
cancel_reservation(reservationId: string, reason?: string) => { reservationId: string, reservationStatus: "ReservationCancelled"|"ReservationPending", refund?: PriceSpecification, penalty?: PriceSpecification }

```

## Entities

```ts
type PhysicianSummary = { physicianId: string, name: string, medicalSpecialty: string[], ratingValue?: number, reviewCount?: integer, isAcceptingNewPatients?: boolean, inNetwork?: boolean, clinicName?: string, addressLocality?: string, distanceMiles?: number, availableSlots?: TimeSlot[], url?: string }
type TimeSlot = { slotId: string, startTime: string, telehealth?: boolean }
type PostalAddress = { streetAddress?: string, addressLocality?: string, addressRegion?: string, postalCode?: string, addressCountry?: string }
type PriceSpecification = { price: number, priceCurrency: string }
type ReservationSummary = { reservationId: string, reservationType: "LodgingReservation"|"FoodEstablishmentReservation"|"FlightReservation"|"TrainReservation"|"BusReservation"|"RentalCarReservation"|"TaxiReservation"|"EventReservation"|"Reservation", reservationStatus: "ReservationConfirmed"|"ReservationPending"|"ReservationHold"|"ReservationCancelled", name: string, startTime: string, endTime?: string, totalPrice?: number, priceCurrency?: string, cancellable?: boolean, freeCancellationUntil?: string }
```

## CUJs (optimal paths)

- **Find an in-network doctor and book** (high, 2 calls): `search_physicians({ medicalSpecialty: $user.medicalSpecialty, location: $user.location, insurancePlan: $user.insurancePlan, startDate: $user.startDate })` → `schedule_appointment({ slotId: $steps.0.items.0.availableSlots.0.slotId })`
- **Check a doctor's reviews, insurance or background** (medium, 2 calls): `search_physicians({ query: $user.query })` → `get_physician({ physicianId: $steps.0.items.0.physicianId })`
- **Look up a condition or symptoms** (high, 1 call): `search_medical_conditions({ query: $user.query })`
- **Look up a drug, side effects or interactions** (high, 1 call): `get_drug({ name: $user.name })`
- **Refill a prescription** (high, 2 calls): `list_prescriptions({ query: $user.query })` → `request_refill({ prescriptionId: $steps.0.prescriptions.0.prescriptionId })`
- **Is my prescription ready?** (medium, 1 call): `list_prescriptions({ query: $user.query })`
- **Book a vaccination at a pharmacy** (medium, 2 calls): `search_pharmacies({ location: $user.location, service: $user.service, startDate: $user.startDate })` → `schedule_appointment({ slotId: $steps.0.items.0.availableSlots.0.slotId, reasonForVisit: $user.service })`
- **Cancel an upcoming appointment** (medium, 2 calls): `list_reservations({ timeframe: "upcoming", query: $user.query })` → `cancel_reservation({ reservationId: $steps.0.reservations.0.reservationId })`
