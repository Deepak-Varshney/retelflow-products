# Hotel v1 contract

Agreement between SERVER (engineers A and B), MOBILE web and DESK web. The server split is in section 8. Follow `../BRIEF.md` for stack, response envelope and base helpers.
The base code is already in the repo; read it first. Response shapes are the types in `web/src/lib/types.ts`, written here as `Type`. If this file and the types differ, the types win.

- One org is one property. "Hotel" below means `org`.
- `Day` is `YYYY-MM-DD` in IST. Money is integer paise. Tax rates are basis points (`500` is 5%).
- MongoDB is standalone, so there are **no transactions**. Safety comes from unique indexes, conditional single-document updates, locks and cleanup (section 4).
- Every model has `org` (indexed first), `createdAt`, `updatedAt`. "ref X" is an ObjectId. Every query filters by `org`.
- Enums are the const lists in `types.ts`; the server repeats them under the same names in `src/config/enums.ts`.

## 1. Resources, actions, roles

Base resources: `users`, `roles`, `settings`, `activity`. Product resources and what each action means:

| Resource | read | create | update | delete |
| --- | --- | --- | --- | --- |
| `rooms` | room types, rooms, blocks | add type or room | edit | deactivate |
| `rates` | plans, rules, calendar | add plan or rule | edit, set a cell | remove rule |
| `reservations` | list, detail, calendar, availability, quote | book | edit header, add a room | cancel, no-show, reinstate |
| `stays` | stay detail | check in | dates, move, rates, check out | (unused) |
| `folios` | folio | post charge, split folio | move, split, bill-to, post nights | void a charge |
| `payments` | list | take deposit or payment | refund, clear credit | void |
| `discounts` | (unused) | discount up to `deskDiscountMaxBps` | any discount | (unused) |
| `invoices` | list, view | issue | (unused) | credit note |
| `guests` | list, detail | add | edit | (unused) |
| `identity` | full ID, foreigner reports | save ID | file or edit reports | erase ID |
| `housekeeping` | rooms and tasks | assign, see everyone's rooms | change room state | (unused) |
| `maintenance` | tickets | report | work on tickets, block and release rooms | close or delete |
| `requests` | guest requests | log one | accept, finish | cancel |
| `menu` | items | add | edit, availability | remove |
| `orders` | orders | place | move forward | cancel |
| `audit` | preview, history | run night audit | (unused) | (unused) |
| `reports` | all reports, owner and manager homes | (unused) | (unused) | (unused) |

Default roles (`src/config/permissions.ts`). C R U D; blank means none. The base always gives `owner` every action, whatever this table says.

| Resource | owner | manager | front_desk | accounts | housekeeping_lead | housekeeper | maintenance | kitchen |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| users | CRUD | CRU | | | | | | |
| roles | CRUD | R | | | | | | |
| settings | CRUD | RU | | R | | | | |
| activity | R | R | | | | | | |
| rooms | CRUD | CRUD | R | R | R | | R | |
| rates | CRUD | CRUD | R | R | | | | |
| reservations | CRUD | CRUD | CRUD | R | | | | |
| stays | CRUD | CRUD | CRU | R | | | | |
| folios | CRUD | CRUD | CRU | CRUD | | | | |
| payments | CRUD | CRUD | CR | CRUD | | | | |
| discounts | CU | CU | C | | | | | |
| invoices | CRD | CRD | CR | CRD | | | | |
| guests | CRU | CRU | CRU | R | | | | |
| identity | CRUD | CRUD | CRU | | | | | |
| housekeeping | CRU | CRU | RU | | CRU | RU | | |
| maintenance | CRUD | CRUD | CR | | CRU | CR | CRU | |
| requests | CRUD | CRUD | CRU | | CRU | RU | RU | |
| menu | CRUD | CRUD | R | | | | | CRU |
| orders | CRUD | CRUD | CRU | | | | | CRUD |
| audit | CR | CR | CR | R | | | | |
| reports | R | R | | R | | | | |

**Row scope**

- H1: a caller with `housekeeping:update` but not `housekeeping:create` or `reservations:read` sees and changes only rooms whose task today is theirs or unassigned. Changing an unassigned one assigns it to them.
- M1: a caller without `rooms:read` sees only tickets they reported. A caller with `maintenance:update` but not `reservations:read` changes only tickets assigned to them, unassigned, or reported by them.
- Q1: `requests` without `reservations:read`: maintenance role sees `repair` only; housekeeping roles see `towels, water, cleaning, laundry, repair`. Implement as: has `housekeeping:read` gives the second list, otherwise `repair`.
- P1: guest phone, email and money are blank (`""`, `0`) in any response to a caller without `guests:read`.
- I1: `Guest.identity` is null without `identity:read`. The full number comes only from `GET /guests/:id/identity`, which writes to the activity log.

## 2. Models

`src/models/<camelName>.model.ts`. Reuse base `Counter`, `Message`, `Notification`, `ActivityLog`.

**Settings** are not a model. They live in `Org.settings` with the shape `HotelSettings`, checked in `services/settings.service.ts` and saved through the base `PATCH /org`. Clients send `guestPage` whole. Name, address, city, state, PIN, phone, email and GSTIN are `Org` fields.
Defaults: `legalName ""` (use the org name), `invoicePrefix "INV"` (1 to 4 of A-Z 0-9), `roundToRupee true`, `checkInTime "13:00"`, `checkOutTime "11:00"`, `weekendDays [5,6]` (0 is Sunday), `earlyCheckInPaise 0`, `lateCheckOutPaise 0`, `requireInspection false`, `deskDiscountMaxBps 1000`, `idRetentionDays 400` (minimum 366), `autoAuditTime null`, `guestPage` with `enabled true`, `ordering true` and empty texts.
**GST registered** means `Org.gstin` is not empty. The first two digits of the GSTIN are the state code.

**HotelDay**: `businessDate Day`. Unique `{org}`. Created with `today()` on first read. Only night audit changes it.

**TaxRule**: `code TAX_CODES`, `name`, `sac`, `from Day`, `slabs [{ uptoPaise number|null, rateBps }]` ascending, last `uptoPaise` null. Unique `{org, code, from}`. The rule for a date is the one with the latest `from <= date`.

**RoomType**: fields of `RoomType` minus `roomCount`. Unique `{org, code}`.

**Room**: `number`, `floor`, `type ref RoomType`, `hk HK_STATES` (default `dirty`), `currentStay ref Stay|null`, `note`, `sort`, `active`. Unique `{org, number}`; index `{org, type, active}`.

**RoomNight** (the lock against double booking): `room ref`, `type ref`, `date Day`, `kind "stay"|"block"`, `holder ObjectId` (Stay or RoomBlock), `expiresAt Date?`.
Indexes: **unique `{org, room, date}`**; `{org, date, type}`; `{org, holder}`; TTL on `expiresAt` with `expireAfterSeconds 0`.

**RoomBlock**: `room`, `from`, `to` (exclusive), `reason`, `ticket?`, `status "active"|"released"`, `createdBy`. Index `{org, room, from}`.

**RatePlan**: fields of `RatePlan`. Unique `{org, code}`; one `isDefault` (setting one unsets the others).

**RateRule**: fields of `RateRule`, `roomTypes [ref]` (empty means all), `weekdays` (empty means all). Index `{org, active, from, to}`.

**Guest**: `name`, `phone` (from `phoneNumber()`), `email`, `nationality` (default `"Indian"`), `gender`, `address`, `city`, `stateName`, `company`, `gstin`, `tags [GUEST_TAGS]`, `preferences`, `notes`,
`identity? { type, last4, enc, expiry, country, verifiedAt, verifiedBy }` with `enc` `select: false`. Indexes `{org, phone}`, `{org, name}`.
For `aadhaar` store `last4` only and leave `enc` empty. Other types: `enc` is AES-256-GCM with `DATA_KEY` (server `.env`, 32 bytes hex). Server A adds `DATA_KEY=` to `.env.example`. With no key, saving fails with 500 "ID records cannot be saved right now." and the server logs the cause.

**Reservation**: `number` (`R-1001`), `clientKey`, `guest ref`, `groupName`, `company`, `source`, `sourceRef`, `billing BILLING_MODES`, `notes`, `status "holding" + RESERVATION_STATUSES`, `checkIn`, `checkOut` (min and max over live stays), `createdBy`.
Unique `{org, number}`, unique `{org, clientKey}`; index `{org, status, checkIn}`. `holding` never leaves the server.

**Stay** (one room in a reservation): `reservation ref`, `guest ref`, `occupants [ref Guest]` (first is the main guest), `room ref`, `type ref`, `roomLocked boolean`, `ratePlan ref`, `mealPlan`, `checkIn`, `checkOut`, `adults`, `children`, `infants`, `extraBeds`, `status "holding" + STAY_STATUSES`, `nightPrices [NightPrice]`, `eta`, `notes`, `checkedInAt/By`, `checkedOutAt/By`, `cancelledAt`, `cancelReason`, `guestToken` (32 random bytes, base64url, `select: false`), `guestDetailsAt?`, `busyUntil Date?`.
Unique `{org, guestToken}`; indexes `{org, status, checkIn}`, `{org, status, checkOut}`, `{org, reservation}`, `{org, guest}`, `{org, room, checkIn}`.

**Folio**: `reservation`, `stay?`, `type FOLIO_TYPES`, `label`, `billTo BillTo`, `status "open"|"closed"`, `busyUntil?`. Index `{org, stay}`, `{org, reservation}`. **Totals are always summed from charges and payments, never stored.**

**Charge**: fields of `Charge` plus `taxCode`, `mealPaise` (meal share after discount, for reports), `splitOf ref?`, `uniqueKey?`, `voidedBy?`.
Unique partial `{org, uniqueKey}` where `uniqueKey` is a string. Indexes `{org, folio}`, `{org, businessDate, kind}`. Voiding unsets `uniqueKey`.
Keys: `night:<stay>:<date>`, `order:<order>`, `cancel:<stay>`, `noshow:<stay>`, `early:<stay>`, `late:<stay>`.

**Payment**: fields of `Payment` (`number` `RC-1001`), `reservation`, `stay?`, `clientKey`, `clearedReference`, `voidedBy?`. Unique `{org, clientKey}`, `{org, number}`; indexes `{org, folio}`, `{org, businessDate, method}`, `{org, method, clearedAt}`.

**Invoice**: a frozen copy with all fields of `Invoice`, plus `against ref?`. Never edited except `status`. Unique `{org, number}`; unique partial `{org, folio}` where `status = "issued"` and `kind` in (`tax_invoice`, `bill`); index `{org, date}`.

**HousekeepingTask**: `date`, `room`, `type`, `status`, `assignee?`, `startedAt`, `doneAt`, `inspectedBy?`, `skipReason?`, `note`. Unique `{org, room, date}`; index `{org, date, assignee}`.

**Ticket**: `number` (`M-101`), `room?`, `area`, `category`, `priority`, `title`, `detail`, `status`, `assignee?`, `block ref?`, `reportedBy ref|null` (null means the guest page), `log [{at, by, text, status}]`, `repairedAt`. Index `{org, status, priority}`, `{org, room}`.

**GuestRequest**: `stay`, `room`, `category`, `text`, `status`, `source`, `handler?`, `doneAt`, `ticket ref?`. Index `{org, status, createdAt}`.

**MenuItem**: fields of `MenuItem`, `active`. Index `{org, category, sort}`.

**Order**: `number` (`K-101`), `clientKey`, `type`, `stay`, `room`, `items`, `note`, `status`, `source`, `subtotalPaise`, `charge?`, `cancelReason`, `readyAt`, `deliveredAt`, `createdBy?`. Unique `{org, clientKey}`; index `{org, status, createdAt}`.

**ForeignReport**: fields of `ForeignReport` minus computed ones (`passportLast4`, `roomNumber`, `overdue`); `guest ref`, `visaNumberEnc` instead of plain text. Unique `{org, stay, guest}`; index `{org, arrivalFiledAt}`.

**NightAudit**: `businessDate`, `status "running"|"done"`, `auto`, `by`, `startedAt`, `finishedAt`, `posted`, `noShows`, `snapshot`. Unique `{org, businessDate}`.

## 3. Endpoints

All under `/api`, all need a token except `/public`. "Perm" is `resource:action`. Lists take `page, limit` and return `Paged<T>`. "Any" means any signed-in user. Mutations return the updated main type and call `logActivity`.
Shared errors: 404 "This <thing> was not found."; 409 lock busy "Someone else is changing this. Try again in a moment."

### Setup

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/hotel-day` | | `HotelDay`; `auditDue` when `today() > businessDate` | any |
| GET `/tax-rules` | | `TaxRule[]` | any |
| POST `/tax-rules` | `{code, name, sac, from, slabs}`; `from` after the business date, or the first rule for that code | `TaxRule` | settings:update |
| DELETE `/tax-rules/:id` | only if `from` is after the business date, else 409 "This rate is already in use. Add a new one with a later start date." | `{}` | settings:update |
| GET, POST `/room-types`; PATCH `/room-types/:id` | fields; `active:false` refused while rooms use it | `RoomType[]`, `RoomType` | rooms:read, create, update |
| GET `/rooms` | `type?, active?` (all rows, not paged) | `Room[]` | rooms:read |
| POST `/rooms` | `{numbers: string[], floor, type, note?}` adds many; duplicates 409 "Room 204 already exists." | `Room[]` | rooms:create |
| PATCH `/rooms/:id` | `{number?, floor?, type?, note?, active?}`; type change or deactivation refused with future RoomNights: "Room 204 has bookings. Move them first." | `Room` | rooms:update; `active:false` needs rooms:delete |
| GET `/room-blocks` | `from, to` | `RoomBlock[]` | rooms:read |
| POST `/room-blocks` | `{room, from, to, reason, ticket?}` | `RoomBlock` | maintenance:update |
| PATCH `/room-blocks/:id/release` | | `RoomBlock` | maintenance:update |

### Rates

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET, POST `/rate-plans`; PATCH `/rate-plans/:id` | fields | `RatePlan[]`, `RatePlan` | rates:read, create, update |
| GET, POST `/rate-rules`; PATCH, DELETE `/rate-rules/:id` | fields | `RateRule[]`, `RateRule` | rates:* |
| GET `/rates/calendar` | `from, days` (max 31) | `RateCalendar` | rates:read |
| PUT `/rates/cells` | `{type, dates: Day[], pricePaise}`; `null` clears. Writes one-day `fixed` rules, priority 100 | `RateCalendar` for the same window | rates:update |

### Availability, reservations, calendar

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/availability` | `checkIn, checkOut` | `Availability` | reservations:read |
| POST `/quote` | `{checkIn, checkOut, lines: [Line]}` | `Quote` | reservations:read |
| GET `/calendar` | `from, days` (7, 14 or 30; phone uses 7) | `Calendar` | reservations:read |
| GET `/reservations` | `search` (number, guest, phone, OTA ref), `status, source, from, to, page` | `Paged<ReservationRow>` | reservations:read |
| POST `/reservations` | `Booking` below | `ReservationDetail` | reservations:create |
| GET `/reservations/:id` | | `ReservationDetail` | reservations:read |
| PATCH `/reservations/:id` | `{guest?, groupName?, company?, source?, sourceRef?, notes?}` | `ReservationDetail` | reservations:update |
| POST `/reservations/:id/rooms` | `{clientKey, checkIn, checkOut, lines}` | `ReservationDetail` | reservations:update |

`Line = { type, ratePlan, room?: Id, rooms?: number (default 1), adults, children, infants, extraBeds?, manualPaise?: number, manualIncludesTax?: boolean }`. `manualPaise` is per night.
`Booking = { clientKey, guest: { _id } | { name, phone, email?, nationality? }, checkIn, checkOut, lines, source, sourceRef?, groupName?, company?, billing?, eta?, notes?, deposit?: { amountPaise, method, reference? } }`.
A repeated `clientKey` returns the first result. The booked guest is linked when phone and name (ignoring case) match, else created.

Errors: 409 "No Deluxe room is free for all 3 nights."; 409 "Room 204 was just booked for 26 Dec. Choose another room."; 422 "Deluxe takes up to 3 guests."; 422 "Christmas week needs at least 2 nights."; 422 "Check-out must be after check-in."; 422 "Arrival cannot be before today."; 403 "Your role can give up to 10% off. Ask a manager."

### Stays

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/stays` | `status, on? (Day), search?, page` | `Paged<StayRow>` | stays:read |
| GET `/stays/:id` | | `StayDetail` | stays:read |
| PATCH `/stays/:id` | `{adults?, children?, infants?, extraBeds?, eta?, notes?, roomLocked?, ratePlan?, occupants?: Id[]}`; guest count or plan reprices unposted nights | `StayDetail` | stays:update |
| POST `/stays/:id/check-in` | `CheckIn` below | `StayDetail` | stays:create |
| PATCH `/stays/:id/dates` | `{checkIn?, checkOut}` | `StayDetail` | stays:update |
| GET `/stays/:id/move-options` | | `MoveOption[]` | stays:read |
| PATCH `/stays/:id/move` | `{room, reprice: boolean, reason?}` | `StayDetail` | stays:update |
| PATCH `/stays/:id/rates` | `{from, to, nightlyPaise, includesTax, reason}` unposted nights only; `to` inclusive | `StayDetail` | stays:update + discount rule 5.4 |
| GET `/stays/:id/cancel-preview` | `kind=cancel or no_show` | `FeePreview` | reservations:read |
| POST `/stays/:id/cancel` | `{kind: "cancel" or "no_show", reason, waiveFee?}`; waiving needs discounts:update | `StayDetail` | reservations:delete |
| POST `/stays/:id/reinstate` | cancelled or no-show, if the room is free; voids the fee | `StayDetail` | reservations:delete |
| POST `/stays/:id/post-nights` | posts nights due (5.5) so they can be discounted or split | `StayDetail` | folios:update |
| GET `/stays/:id/check-out` | | `CheckOutPreview` | stays:read |
| POST `/stays/:id/check-out` | `{addLateFee, nextDestinations?: [{guest, text}]}` | `StayDetail` | stays:update |
| POST `/stays/:id/guest-link` | `{reset?: boolean, send?: boolean}`; `send` records a WhatsApp message with template `guest_link` | `StayDetail` | stays:update |

`CheckIn = { occupants: [{ guest?: Id, name, phone?, email?, nationality, gender?, address?, identity?: { type, number, expiry?, country? }, foreign?: { passportNumber, visaNumber, visaType, oci, arrivedFrom, purpose, previousStay, contactPhone?, contactEmail?, remarks? } }], room?: Id, addEarlyFee: boolean, allowDirty?: boolean, deposit?: { clientKey, amountPaise, method, reference? } }`

Errors: 409 "Room 204 is still occupied."; 409 "Room 204 is not ready. Ask housekeeping or choose another room." (`allowDirty` overrides); 422 "Add an ID for the main guest."; 422 "Passport and visa details are needed for Anna Becker." (nationality other than Indian, or `oci`); 409 "₹2,340 is still due on the room bill."; 409 "Return ₹500 to the guest before check-out."; 409 "Order K-104 is still open."; 409 "This is the last room of the group. ₹12,400 is due on the group bill."; 409 "Night of 24 Dec is already billed. Check-out cannot be earlier than 25 Dec."

### Folios, payments, invoices

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/folios/:id` | | `Folio` | folios:read |
| POST `/stays/:id/folios` | `{label, billTo?}`; at most 4 per stay | `Folio` | folios:create |
| PATCH `/folios/:id` | `{label?, billTo?}` | `Folio` | folios:update |
| POST `/folios/:id/charges` | `{clientKey, kind (manual kinds), description, qty, unitPaise}`; `uniqueKey = "manual:" + clientKey` | `Folio` | folios:create |
| POST `/charges/:id/void` | `{reason}` | `Folio` | folios:delete |
| POST `/folios/:id/move` | `{chargeIds, paymentIds?, to}`; `to` in the same reservation | `Folio` (source) | folios:update |
| POST `/charges/:id/split` | `{amountPaise, to}`; taxable amount to move to folio `to` | `Folio` (source) | folios:update |
| POST `/folios/:id/discount` | `{kind: "percent" or "amount", value, scope: "room" or "all", reason}`; percent in bps; `value 0` removes | `Folio` | discounts:create |
| GET `/payments` | `from, to, method, kind, uncleared, search, page` | `Paged<Payment>` | payments:read |
| POST `/folios/:id/payments` | `{clientKey, kind, method, amountPaise, reference?, dueFrom?}` | `Folio` | payments:create; `refund` payments:update |
| POST `/payments/:id/void` | `{reason}` | `Payment` | payments:delete |
| POST `/payments/:id/clear` | `{method, reference}` for `credit` | `Payment` | payments:update |
| POST `/folios/:id/invoice` | closes the folio; balance must be 0. For cancelled stays and split bills paid early | `Invoice` | invoices:create |
| GET `/invoices` | `from, to, kind, search, page` | `Paged<InvoiceRow>` | invoices:read |
| GET `/invoices/:id` | | `Invoice` | invoices:read |
| POST `/invoices/:id/credit-note` | `{reason}` full amount; reopens the folio | `Invoice` (the note) | invoices:delete |
| POST `/invoices/:id/send` | WhatsApp template `invoice`, body has number and total | `{}` | invoices:create |

Errors: 422 "Only ₹1,200 is due on this bill."; 422 "Only ₹500 can be returned."; 422 "Enter the UPI reference number." (`upi`, `card`, `bank`, `cheque` need a reference); 422 "Enter who will pay."; 409 "This bill is closed. Issue a credit note to change it."

### Guests and ID

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/guests` | `search, tag, page` | `Paged<Guest>` | guests:read |
| POST `/guests`; PATCH `/guests/:id` | profile fields | `Guest` | guests:create, update |
| GET `/guests/:id` | | `GuestDetail` | guests:read |
| GET `/guests/:id/identity` | | `GuestIdentity` | identity:read, logged |
| PUT `/guests/:id/identity` | `{type, number, expiry?, country?}` | `Guest` | identity:create |
| DELETE `/guests/:id/identity` | 409 "Keep this record until 24 Jan 2028." inside the retention time | `Guest` | identity:delete |
| GET `/foreign-reports` | `state=arrival or departure or filed, page` | `Paged<ForeignReport>` | identity:read |
| PATCH `/foreign-reports/:id` | details, or `{arrivalReference}` marks arrival filed, `{departureFiled: true}` marks departure filed | `ForeignReport` | identity:update |

### Housekeeping, maintenance, requests

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/housekeeping/mine` | | `HkMine`, next room first | housekeeping:read, H1 |
| GET `/housekeeping/board` | `floor?, hk?, assignee?` | `HkBoard` | housekeeping:create or reservations:read (check in controller) |
| PATCH `/housekeeping/rooms/:roomId` | `{hk}` or `{skip: SkipReason, note?}` or `{note}` | `HkRoom` | housekeeping:update, H1 |
| POST `/housekeeping/assign` | `{rooms: Id[], assignee: Id or null, type?}` | `HkBoard` | housekeeping:create |
| GET `/housekeeping/staff` | users with `housekeeping:update` and not `reservations:read` | `Ref[]` | housekeeping:create |
| GET `/maintenance` | `status, mine, room, search, page` | `Paged<Ticket>` | maintenance:read, M1 |
| POST `/maintenance` | `{room?, area?, category, priority, title, detail?, block?: {from, to}}`; `block` needs maintenance:update | `Ticket` | maintenance:create |
| GET `/maintenance/:id` | | `TicketDetail` | maintenance:read, M1 |
| PATCH `/maintenance/:id` | `{status?, assignee?, priority?, note?, releaseBlock?}`; `closed` needs maintenance:delete | `TicketDetail` | maintenance:update, M1 |
| GET `/maintenance/staff` | | `Ref[]` | maintenance:read |
| GET `/requests` | `status, page` | `Paged<GuestRequest>` | requests:read, Q1 |
| POST `/requests` | `{stay, category, text}` | `GuestRequest` | requests:create |
| PATCH `/requests/:id` | `{status}`; `accepted` sets handler; cancel needs requests:delete | `GuestRequest` | requests:update, Q1 |

A `repair` request also opens a `normal` ticket for that room and links it. Marking the ticket `repaired` finishes the request.

### Menu and orders

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET, POST `/menu`; PATCH, DELETE `/menu/:id` | fields | `MenuItem[]`, `MenuItem` | menu:* |
| GET `/orders/rooms` | in-house stays that can be charged | `OrderRoom[]` | orders:create |
| GET `/orders` | `status, from, to, search, page` | `Paged<Order>` | orders:read |
| POST `/orders` | `{clientKey, stay, type, items: [{menuItem, qty, note?}], note?}`; prices come from the menu | `Order` | orders:create |
| PATCH `/orders/:id` | `{status}` one step forward, or `{status: "cancelled", reason}` before `delivered` | `Order` | orders:update; cancel orders:delete |

### Homes, night audit, reports

| Method, path | Query or body | Returns | Perm |
| --- | --- | --- | --- |
| GET `/home/front-desk` | | `FrontDeskHome` | stays:create |
| GET `/home/manager`, `/home/owner` | | `ManagerHome`, `OwnerHome` | reports:read |
| GET `/home/accounts` | | `AccountsHome` | payments:read |
| GET `/home/kitchen` | | `KitchenHome` | orders:read |
| GET `/night-audit` | | `NightAuditPreview` | audit:read |
| POST `/night-audit` | `{businessDate, noShows: Id[], keep: Id[]}` | `NightAudit` | audit:create |
| GET `/night-audit/history` | `page` | `Paged<NightAudit>` | audit:read |
| GET `/reports/occupancy`, `/reports/collections`, `/reports/tax` | `from, to` (max 366 days) | `OccupancyReport`, `CollectionsReport`, `TaxReport` | reports:read |
| GET `/reports/receivables` | | `ReceivablesReport` | reports:read |

### Public guest page (no token)

`:token` is `Stay.guestToken`. Valid from booking until 3 days after `checkOut`, while status is not cancelled or no-show and `guestPage.enabled`. Otherwise 404 "This link is no longer active. Please call the hotel." Limit 60 reads and 10 writes per token per 10 minutes, and 100 requests per IP per 10 minutes.

| Method, path | Body | Returns |
| --- | --- | --- |
| GET `/public/stay/:token` | | `GuestPage` |
| PATCH `/public/stay/:token/details` | `{phone?, email?, address?, city?, nationality?, eta?}`, only while `booked` | `GuestPage` |
| POST `/public/stay/:token/requests` | `{category, text}`, only `in_house`, at most 10 open | `GuestPage` |
| GET `/public/stay/:token/menu` | | `GuestMenu` |
| POST `/public/stay/:token/orders` | `{clientKey, items, note?}`, only `in_house` with ordering on | `GuestPage` |

Never expose ids of other records, last name, saved phone, address, ID, notes, tags or staff names. Room number and wifi appear only while `in_house`. The address sent is written but never returned. `upiUrl` is `upi://pay?pa=&pn=&am=&cu=INR` when `upiId` is set and `balancePaise > 0`; a payment is recorded by staff, never by this page. With `billing: "master"`, show only the room's own folio and `expectedPaise: null`.

## 4. Safety without transactions

**4.1 Claiming nights.** Every stay always has a real room. If the caller gave none, the server picks one and leaves `roomLocked: false`. There is no unassigned booking and no overbooking in v1.

`claimNights({ org, room, type, dates, kind, holder })`:
1. `insertMany` in date order with `expiresAt = now + 2 min`, `ordered: true`.
2. On duplicate key (11000): delete this holder's rows inserted by this call (keep the inserted `_id`s in memory), delete any already expired row for that room and dates, retry once, then report a conflict.

Creating a reservation:
1. Return the existing one if `clientKey` exists. Generate ids in memory.
2. For each line, list candidate rooms: requested room only, or active rooms of the type with no RoomNight in the dates, ordered by smallest idle gap before and after, then `sort`. Claim the first that succeeds. If one line fails, delete every night held by the new stays and return 409.
3. Insert reservation and stays with status `holding`, then folios.
4. `updateMany` those nights with `$unset expiresAt`. If the matched count is not the expected number, clean up everything and return 409.
5. Set stays to `booked` and the reservation to `confirmed`, record the deposit, send the notification.

`services/cleanup.service.ts` runs at server start and every 5 minutes through `node-cron` in `services/jobs.service.ts`: `holding` records older than 5 minutes are deleted with their nights and folios. Two people booking the last room: one insert wins on `{org, room, date}`, the other gets 409.

**4.2 Changing nights.** Extend: claim new nights, update the stay, confirm the nights. Shorten: update the stay, then delete its nights outside the range. Move: claim the new room, update the stay, confirm, then delete old nights. In-house moves affect dates from the business date on; earlier nights keep the old room. Any failure deletes only what this call inserted. Blocks use the same function.

**4.3 Locks.** `withLock(Model, id, fn)`: `findOneAndUpdate({ _id, org, $or: [{busyUntil: null}, {busyUntil: {$lt: now}}] }, { busyUntil: now + 10s })`, up to 5 tries 100 ms apart, then 409. Release in `finally`. Every stay change locks the stay; every charge, payment, discount, move, split and invoice locks the folio. Order: stay first, then folios by ascending `_id`.

**4.4 Repeat-safe writes.** Payments, manual charges, orders and reservations use `clientKey` (the form makes a UUID when it opens). Nights, fees and orders use `Charge.uniqueKey`. A duplicate key on these returns the existing record. Check-out and night audit can therefore be run again after a crash and continue.

**4.5 Check-in.** `Room.findOneAndUpdate({ _id, currentStay: null }, { currentStay: stay })`, then stay `booked` to `in_house`. If the second step fails, clear `currentStay`.

## 5. Business rules

**5.1 Business date.** `HotelDay.businessDate` moves only through night audit. Charges by hand and payments carry it. Room nights carry their own date. Bookings may start from `min(businessDate, today())`. Check-in is allowed when `checkIn <= max(businessDate, today())`.

**5.2 Price of a night** (tax not included):
1. `room` = `weekendPaise` when the weekday is in `weekendDays`, else `basePaise`.
2. Apply the one active RateRule that matches type, date and weekday with the highest `priority`; tie: shorter date span, then newest. `fixed` replaces, `percent` adds `round(room * value / 10000)`, `amount` adds. Never below 0. `minNights` of the arrival date's rule applies to the stay.
3. `extra` = `max(0, adults - base) * extraAdultPaise + max(0, children - max(0, base - adults)) * extraChildPaise`. Infants are free and are not counted against `maxOccupancy`. `extraBeds` defaults to the extra adults and is information for housekeeping.
4. `meal` = `adults * mealAdultPaise + children * mealChildPaise`.
5. A manual price replaces `room + extra + meal` as one amount: `extra` and `meal` become 0, `source: "manual"`.

The result is saved on the stay as `nightPrices`. Later rate changes do not touch existing bookings.

**5.3 Tax.**
- `taxable = room + extra + meal - discount` for one room for one night. The room tax slab is picked on this whole amount: first slab where `uptoPaise` is null or `taxable <= uptoPaise`. Bundled meals follow the room's rate.
- `cgst = roundHalfUp(taxable * rateBps / 20000)`, `sgst` the same, `total = taxable + cgst + sgst`. Compute per charge, then add up. Never tax a sum again.
- Only CGST and SGST in v1. Place of supply is the hotel's own state.
- Kinds: `room` uses `room`; `food` uses `food`; laundry, transport, minibar, damage, other use `service`. `early_check_in`, `cancellation` and `no_show` use the rate of the first night, `late_check_out` the rate of the last night.
- No GSTIN on the org: every rate is 0 and the document is a `bill`, not a tax invoice.
- Price including tax (`manualIncludesTax`): for each slab, `taxable = roundHalfUp(gross * 10000 / (10000 + rateBps))`; accept the first slab whose range contains it. If none does, 422 "No tax slab gives exactly ₹8,000. Use up to ₹7,875 or from ₹8,850.01.", with both numbers worked out from the slab data.
- No rate, limit or SAC in code. The seed creates TaxRules: `room` SAC 9963 up to 750000 paise 500 bps, above 1800 bps, from `2025-09-22`; `food` SAC 9963 500 bps; `service` SAC 9997 1800 bps, shown with "Confirm with your accountant"; `none` 0. The setup screen says that a restaurant in a hotel that sold any room above ₹7,500 a day last financial year is normally taxed at 18%, so `food` may need changing.

**5.4 Discounts.** On a folio: `percent` or `amount` (before tax) over open posted charges in scope (`room` kind, or all). Share an amount by `gross` with largest remainder so shares add up exactly. It replaces any earlier folio discount. Recompute each charge's tax, and pick the room slab again, except on split charges, which keep their rate. With only `discounts:create`, the total discount cannot exceed `deskDiscountMaxBps` of the gross in scope. A manual or changed nightly price below the computed price counts as a discount for the same limit; there, no discount permission at all also means 403.

**5.5 Posting nights.** `postNight(stay, date)` creates one `room` charge with `parts` (Room, Extra guests, Meals) on the stay's folio, or the master folio when `billing` is `master`. Night audit posts each date. Check-in posts nights before the business date (guest came after the audit). Check-out and `/post-nights` post every unposted night in `[checkIn, leave)` where `leave = min(checkOut, max(today(), checkIn + 1))`.

**5.6 Folio totals.** Sum non-void charges and recorded payments (refunds subtract). With `roundToRupee`, `roundOff = nearest 100 paise of the sum - sum` and is always inside `totalPaise`, so what the desk collects, the balance and the invoice agree. A payment cannot exceed the balance plus the expected nights, except a `deposit` on a `booked` stay, which is limited to the expected total. A refund cannot exceed what was paid beyond current charges.
Each stay gets one `stay` folio. A reservation with `billing: "master"` also gets one `master` folio. Deposits at booking go to the master folio if there is one, else the first stay's folio. Default billing is `each`.

**5.7 Move and split.** Moving updates each charge with `{folio: from, invoice: null, status: "posted"}` in the filter. Splitting keeps the first part's `uniqueKey`; the second part gets `taxable = amount`, its tax is computed on it, and the first part becomes original minus second for taxable, CGST, SGST and total. Both keep `rateBps`. Discount and `mealPaise` split in proportion, remainder to the first.

**5.8 Pay later (`credit`).** Settles the folio but is not money received. It stays in receivables until cleared. Collections count it on the clear date under the cleared method. Use it for company billing and prepaid OTA bookings.

**5.9 Invoices.** Issued on check-out for every folio with charges, or by hand. Lock the folio, check balance 0, close it, take the number last, insert the frozen copy, stamp the charges. If an issued invoice already exists for the folio, return it. Number: `PREFIX/YYZZ/00001` by financial year (April to March), counter key `invoice:2627`; credit notes `PREFIX/CN2627/0001`. At most 16 characters. A credit note covers the full invoice, marks it `cancelled`, clears the stamps and reopens the folio. Payments stay. `billTo` with a GSTIN is checked for 15 characters and the pattern `^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$`.

**5.10 Cancel and no-show.** Fee before tax: `none` 0; `first_night` first night's taxable; `percent` `feeBps` of all nights' taxable; `full` all nights. Cancelling at least `freeCancelHours` before `checkIn` at `checkInTime` costs nothing. Status is set first, then nights are deleted, then the fee charge is posted. Money above the fee is **not** refunded by itself; the stay appears under "To refund" until someone records it. When no stay is left alive, the reservation becomes `cancelled`.

**5.11 Early and late.** The screen suggests the fee when check-in is before `checkInTime`, or check-out is more than 60 minutes after `checkOutTime` on the last day. Staff decide. The preview warns when the room has an arrival that day.

**5.12 Check-out.** Lock stay; no open orders; post nights; add the late fee if chosen; every own folio must be 0; the last room of a master group also needs the master folio at 0; issue invoices; set `checked_out` and shorten `checkOut` if leaving early (delete later nights); clear `Room.currentStay`; room to `dirty`; upsert today's task as `departure`; set `departedAt` on foreigner reports; notify housekeeping leads.

**5.13 Room states.** `hk` moves:

| From | To | Who |
| --- | --- | --- |
| dirty | cleaning, clean | housekeeping:update |
| cleaning | clean, dirty | housekeeping:update |
| clean | inspected, dirty | inspected needs housekeeping:create |
| inspected | dirty | housekeeping:update |

Anything else: 409 "Room 204 is already clean." The task follows: `cleaning` starts it, `clean` finishes it, `skip` marks it skipped and leaves `hk`. Going back to `dirty` reopens it as `touch_up`. Ready for check-in means `clean` or `inspected`; with `requireInspection`, only `inspected`.
`RoomState`: `blocked` if vacant with an active block covering the business date; else `occupied_` or `vacant_` plus `dirty`, `cleaning` or `ready`. Releasing a block sets the room `dirty`.

**5.14 Night audit** for business date D:
1. `tooEarly` until 22:00 IST on D. 422 "Night audit for 24 Dec can run after 10 pm."
2. Blockers: in-house stays with `checkOut <= D` ("Extend or check out"), orders not delivered or cancelled. Arrivals with `checkIn <= D` still booked must each be in `noShows` or `keep` (coming late).
3. Create `NightAudit` for D as `running` (unique). If one exists as `running` for over 2 minutes, take it over. If `done`, return it.
4. Mark no-shows with their fee. `postNight` for each in-house stay with D in its dates.
5. Occupied rooms go to `dirty`. Create tasks for D+1: `departure` when `checkOut = D+1`, else `stayover`; vacant dirty rooms `touch_up`; assignee copied from D when that user is active.
6. Erase IDs of guests whose last check-out is older than `idRetentionDays` and who have no live stay.
7. Save the snapshot, move `HotelDay.businessDate` from D to D+1 with D in the filter, set `done`.

If `autoAuditTime` is set, a timer checks every 5 minutes after that time on D+1. It runs with all pending arrivals in `keep`; with other blockers it does not run, and tells owner and manager once.

**5.15 Reports.** Computed live from data; snapshots are the record of what the audit saw.
`sold` = RoomNights of kind stay on that date. `available` = active rooms minus blocked. `occupancy = sold / available`. `roomRevenue` = taxable of `room` charges minus `mealPaise`. `ADR = roomRevenue / sold`. `RevPAR = roomRevenue / available`. Division by zero gives 0. For a range, divide sums; do not average days. Tax report adds invoice lines by invoice date and subtracts credit notes by their date. Reports list a day only up to the business date.

**5.16 Orders.** `placed`, `preparing`, `ready`, `delivered`. On `delivered` post one `food` charge to the stay's own folio (even in a master group) and link it. Orders only for in-house stays. If the folio is closed: 409 "The room bill is closed."

**5.17 Foreign guests.** At check-in create a ForeignReport for each foreign or OCI occupant, `arrivalDueAt = checkedInAt + 24h`; at check-out `departureDueAt = departedAt + 24h`. The product does not submit to the government portal. Staff copy the fields, file them there, then mark filed.

**5.18 Notifications.** New booking: front desk. Room ready for a guest arriving today: front desk. Guest request: roles by Q1 and front desk. New order: kitchen. Order ready: front desk. Urgent ticket: maintenance and manager. Foreigner report 4 hours before due: front desk (checked by the 5-minute timer, once).

**Limits.** Stay up to 90 nights; bookings up to 540 days ahead; 20 rooms per booking; `limit` up to 100.

## 6. Web

### Ownership

| | MOBILE | DESK |
| --- | --- | --- |
| Shared files | `app/theme.css`, `app/fonts.ts`, `lib/nav.ts`, `lib/public-paths.ts`, `lib/status-tones.ts`, `lib/brand.ts` colours, `components/brand.tsx`, login look, `components/hotel/room-tag.tsx` | `components/settings/product-settings.tsx` |
| Folders | `components/mobile/**`, `actions/{housekeeping,maintenance,requests,guests,rooms,foreign,guest-page}.ts` | `components/desk/**`, `actions/{reservations,stays,folios,payments,invoices,rates,menu,orders,audit,setup}.ts` |

Neither imports the other's actions; each writes its own `Picker` search action. The one shared component, built by MOBILE:

```ts
export function RoomTag(props: { number: string; state: RoomState; size?: "sm" | "md" | "lg"; out?: boolean; className?: string }): React.JSX.Element
```

`out` draws the empty hook (key is with the guest); default is `state.startsWith("occupied")`. `RoomState` colours are extra variables in `theme.css`, exposed by a second `@theme inline` block in that file: `--ready`, `--dirty`, `--cleaning`, `--occupied`, `--blocked`, `--danger`, `--brass` (use `bg-ready`, `text-dirty`, ...). Always pair colour with a word or icon.

Palette from the PRD to base variables: Background `--background`; Surface `--card`, `--popover`, `--shell`; Raised `--muted`, `--secondary`; Border `--border`, `--input`; Text `--foreground`; Muted text `--muted-foreground`; Primary `--primary`, `--ring`, `--brand`; Primary soft `--accent`, `--brand-soft`, `--shell-active`; Ready also `--success`; Dirty also `--warning`; Occupied also `--info`; Danger also `--destructive`. Charts: primary, brass, ready, occupied, blocked.

`STATUS_TONES` (MOBILE writes, DESK may rely on it). success: `clean, inspected, vacant_ready, in_house, done, delivered, ready, issued, confirmed`. warning: `dirty, vacant_dirty, occupied_dirty, placed, open, waiting, no_show, arrival_due`. info: `cleaning, doing, preparing, in_progress, accepted, occupied_ready, booked`. danger: `urgent, void, cancelled, overdue`. Everything else is neutral. Pass `LABELS[status]` as the badge text.

`HOME`: owner `/owner`, manager `/overview`, front_desk `/front-desk`, accounts `/accounts`, housekeeping_lead `/housekeeping/board`, housekeeper `/housekeeping`, maintenance `/maintenance`, kitchen `/kitchen`.
`PUBLIC`: `/g`.

`NAV` groups: **Today** (`/owner`, `/overview`, `/front-desk`, `/accounts`, each shown to its role only through `roles`), **Bookings** (`/calendar`, `/reservations`, `/guests`, `/foreign-guests`), **Operations** (`/housekeeping`, `/housekeeping/board`, `/maintenance`, `/requests`, `/kitchen`, `/orders`), **Money** (`/payments`, `/invoices`, `/reports`, `/night-audit`), **Setup** (`/rooms`, `/rates`, `/menu`), then the base **Administration** group.

`DOCK`:

| Role | Items |
| --- | --- |
| owner | `/owner`, `/calendar`, `/reports`, `/payments` |
| manager | `/overview`, `/calendar`, `/housekeeping/board`, `/reports` |
| front_desk | `/front-desk`, `/calendar`, `/reservations`, `/requests` |
| accounts | `/accounts`, `/payments`, `/invoices`, `/reports` |
| housekeeping_lead | `/housekeeping/board`, `/requests`, `/maintenance` |
| housekeeper | `/housekeeping`, `/requests`, `/maintenance` |
| maintenance | `/maintenance`, `/requests` |
| kitchen | `/kitchen`, `/orders`, `/menu` |

### MOBILE screens

| Route | Roles | Data | Contents |
| --- | --- | --- | --- |
| `/owner` | owner | `/home/owner` | Occupancy as a filling key rack, today's revenue, money collected by method, outstanding, month against the same days last month, 14-day trend, next 7 days, things to watch. Read in one scroll on a phone. |
| `/housekeeping` | housekeeper | `/housekeeping/mine` | Next room as one large card with a full-width button: Start cleaning, then Mark clean. Below, the rest of today's rooms with arriving and leaving marks. Each card: Could not clean (reason sheet), Report a problem. Progress "7 of 12". |
| `/housekeeping/board` | lead, manager, owner, front desk | `/housekeeping/board` | Rooms by floor as tags. Counts double as filters. Select many and assign. Tap a room: state buttons, assignee, note, Inspect. Assign controls only with `housekeeping:create`. |
| `/maintenance` | maintenance, lead, housekeeper, front desk, manager, owner | `/maintenance` | Urgent first, Mine and All, Report sheet (room, category tiles, one line). |
| `/maintenance/[id]` | same | `/maintenance/:id` | Detail, log, sticky button for the next step, block room by dates, release. |
| `/requests` | front desk, lead, housekeeper, maintenance, manager | `/requests` | Open requests with age, Accept, then Done. `LiveRefresh`. |
| `/guests` | front desk, manager, owner, accounts | `/guests` | Search by name or phone, tag filter, call and WhatsApp buttons. |
| `/guests/[id]` | same | `/guests/:id` | Profile, preferences, stay history, ID as last 4 with "Show full number" (`identity:read`). |
| `/foreign-guests` | front desk, manager, owner | `/foreign-reports` | Tabs Arrivals to file, Departures to file, Filed. Time left. Copy button per field, "Mark as filed" with reference. Link to indianfrro.gov.in. |
| `/rooms` | manager, owner | `/room-types`, `/rooms`, `/room-blocks` | Types with occupancy and prices, add many rooms at once, blocks. |
| `/g/[token]` | public | `/public/stay/:token` | Tag with room number, dates, wifi with copy, request tiles, meals, bill preview, UPI link, call hotel. Before arrival: directions, details form, arrival time. After: bill summary. |
| `/g/[token]/menu` | public | `/public/stay/:token/menu` | Menu by category, veg filter, basket bar, place order. |
| Login look | public | base | Key rack scene at night, form usable at 360px. |

### DESK screens

| Route | Roles | Data | Contents |
| --- | --- | --- | --- |
| `/front-desk` | front desk | `/home/front-desk` | Key rack of all rooms, arrivals and departures with one-tap Check in and Check out, in-house search, requests, foreigner reports due, New booking and Walk-in buttons, audit reminder. |
| `/overview` | manager | `/home/manager` | Needs attention list, today's counts, week chart, team, recent activity. |
| `/accounts` | accounts | `/home/accounts` | Today's collection by method, due today, to refund, receivables, recent invoices. |
| `/calendar` | front desk, manager, owner | `/calendar` | Tape chart, see below. |
| `/reservations` | front desk, manager, owner, accounts | `/reservations` | Search, filters, `DataList`. |
| `/reservations/new` | front desk, manager, owner | `/availability`, `/quote`, `/rate-plans` | One page: dates, room types with live free count, guests, plan, guest picker, source, deposit, running total with tax. `?walkin=1` presets tonight and goes on to check-in. Takes `?room=&checkIn=&checkOut=` from the calendar. |
| `/reservations/[id]` | same as list | `/reservations/:id` | Header, rooms, group bill, add room, cancel. |
| `/stays/[id]` | front desk, manager, owner, accounts | `/stays/:id` | Room tag, dates, guests, nights and prices, bills, move, extend, guest link with copy and WhatsApp buttons, timeline. |
| `/stays/[id]/check-in` | front desk, manager, owner | `/stays/:id`, `/stays/:id/move-options` | Guests and ID, foreigner fields only when needed, room, early fee, deposit. One sticky button. |
| `/stays/[id]/check-out` | same | `/stays/:id/check-out` | Bill review, post nights, discount, late fee, take payment, Finish. Then print or share the invoice. |
| `/folios/[id]` | front desk, accounts, manager, owner | `/folios/:id` | Charges and payments, add charge, take payment, discount, move, split, void, bill-to with GSTIN. |
| `/payments` | accounts, front desk, manager, owner | `/payments` | List, filters, void, refund link, Pay later tab with Clear. |
| `/invoices`, `/invoices/[id]` | same | `/invoices` | List; A4 print with `Letterhead`, tax summary, amount in words, credit note. |
| `/kitchen` | kitchen | `/home/kitchen` | Orders by status with age and one next-step button. `LiveRefresh`. Works on a wall tablet and a phone. |
| `/orders` | kitchen, front desk, manager, owner | `/orders`, `/orders/rooms`, `/menu` | History and a fast New order: room, items, send. |
| `/menu` | kitchen, manager, owner | `/menu` | Items by category, price, available switch. |
| `/rates` | manager, owner, front desk (read) | `/rates/calendar`, `/rate-plans`, `/rate-rules` | Tabs: price grid (edit cells, drag to select dates), seasons and rules, plans. |
| `/night-audit` | front desk, manager, owner, accounts (read) | `/night-audit`, `/night-audit/history` | Three steps: settle arrivals, settle departures and orders, review and run. History. |
| `/reports` | manager, owner, accounts | `/reports/*` | Tabs: Occupancy, Collections, Tax, Receivables. Date range, chart, table, print, CSV made in the browser. |
| `/settings` (base page) | manager, owner | `me.org.settings`, `/tax-rules` | Fill `components/settings/product-settings.tsx`: times, weekend days, fees, discount limit, bill settings, guest page, automatic audit, and tax rates by start date. Save with `saveSettings`. |

**Tape chart.** CSS grid: room column 88px, day columns 44 to 64px, sticky header and room column, scrolls inside its own box. Bars start at 50% of the arrival day and end at 50% of the departure day so changeovers read. Colour by status, claret edge when money is due, hatch for blocks. Pointer drag moves a bar to another room (`/move`) or drags an edge (`/dates`), with the change shown at once and put back on error. Drag on empty cells opens New booking. Keyboard: arrows move, Enter opens. Render only rows in view above 40 rooms.
Phone: a day strip on top, then for the chosen day one row per room with its tag, guest, "leaves 26 Dec", grouped Arriving, Staying, Leaving, Free. Tap a free room to book, tap a guest to open the stay. No dragging on phones; Move and Extend are buttons on the stay.

**Phone rule for DESK screens.** `/front-desk`, `/calendar`, check-in, check-out and folio must be fully usable at 360px with a sticky main button.

## 7. Demo data (`src/scripts/demo.ts`)

Dates are relative to `today()`. The script wipes the local `rft_hotel` database first and stops unless `assertLocalDatabase` allows it. Use the services, not raw inserts, for bookings, charges, payments, orders and audits, so totals agree. The hotel and people are made up.

- **Hotel:** Hotel Kesar Haveli (demo), Jaipur, Rajasthan. GSTIN `08AAAAA0000A1Z5` (placeholder). Prefix `KH`. UPI ID empty.
- **Users:** one per role, `<role>@hotel.demo` (underscores become dots), plus a second front desk user and three housekeepers in all. Phones `+919000000001` onwards. Password from `DEMO_PASSWORD`; never print it.
- **Room types:** Standard (STD, 8 rooms 101-108, base 2, max 3, ₹2,200, weekend ₹2,500), Deluxe (DLX, 8 rooms 201-208, base 2, max 4, ₹3,200, ₹3,600), Family (FAM, 4 rooms 301-304, base 4, max 6, ₹4,800, ₹5,400), Haveli Suite (STE, 2 rooms 401-402, base 2, max 4, ₹8,500, ₹9,500). Extra adult ₹700, child ₹350.
- **Plans:** EP (default), CP with ₹250 per adult and ₹150 per child, MAP with ₹650 and ₹400, and EP non-refundable. Default: free cancel until 48 hours, then first night; no-show first night.
- **Rules:** year end +25% (20 Dec to 2 Jan, minimum 2 nights only from 30 Dec to 1 Jan), a midweek -10% on Standard.
- **Tax rules:** as in 5.3.
- **Guests:** 40 with varied Indian names, 2 foreign guests, 3 companies, 3 VIP. ID numbers are obviously fake.
- **History:** 45 past days at 55 to 80% occupancy with closed audits, mixed payment methods, 2 cancellations, 1 no-show, 1 credit note, 2 uncleared `credit` payments.
- **Today:** 13 in house (one suite above the slab limit, one group of 4 with a master bill, one foreign guest with the arrival report still to file), 5 arrivals, 4 departures, 1 blocked room with its ticket.
- **Ahead:** 30 days of bookings, thinner with time.
- **Operations:** today's tasks shared among three housekeepers in mixed states, 5 tickets (1 urgent), 4 requests, 24 menu items in 5 categories, 4 live orders.
- Print one guest link when finished.

## 8. Server split

Neither engineer edits the other's files. Import the names below exactly as written; do not wait for them to exist.

| | A: `routes/part-a.ts` | B: `routes/part-b.ts` |
| --- | --- | --- |
| Endpoints | Setup, Rates, Availability and reservations and calendar, Stays (except `/stays/:id/folios`), Night audit | Folios and payments and invoices (with `/stays/:id/folios`), Guests and ID, Housekeeping and maintenance and requests, Menu and orders, Homes, Reports, Public |
| Models | HotelDay, TaxRule, RoomType, Room, RoomNight, RoomBlock, RatePlan, RateRule, Reservation, Stay, NightAudit | Folio, Charge, Payment, Invoice, Guest, ForeignReport, HousekeepingTask, Ticket, GuestRequest, MenuItem, Order |
| Other files | `config/permissions.ts`, `config/enums.ts`, `utils/lock.ts`, `services/settings.service.ts`, `services/jobs.service.ts`, `services/cleanup.service.ts`, `scripts/demo.ts`, `.env.example` | `utils/secret.ts` (AES-256-GCM `encrypt`, `decrypt`) |

`Oid` is `Types.ObjectId`. All functions are named exports. `by` is the acting user's id, or null for the system and guest page.

```ts
// A
// utils/lock.ts: re-reads the document after locking and passes it on
withLock<T, R>(model: Model<T>, org: Oid, id: Oid, fn: (doc: HydratedDocument<T>) => Promise<R>): Promise<R>
// services/settings.service.ts
hotelSettings(org: Oid): Promise<HotelSettings>            // defaults merged in
// services/day.service.ts
businessDate(org: Oid): Promise<string>
usersWith(org: Oid, resource: string, action: Action): Promise<Oid[]>   // active users whose role has it, for notify()
// services/tax.service.ts
taxFor(org: Oid, code: TaxCode, date: string, taxablePaise: number): Promise<{ sac: string; rateBps: number; cgstPaise: number; sgstPaise: number }>
taxAt(rateBps: number, taxablePaise: number): { cgstPaise: number; sgstPaise: number }
// services/room.service.ts
roomStates(org: Oid): Promise<Map<string, RoomState>>      // by room id, for the business date
roomCounts(org: Oid): Promise<RoomCounts>
createBlock(org: Oid, input: { room: Oid; from: string; to: string; reason: string; ticket?: Oid }, by: Oid | null): Promise<RoomBlockDoc>
releaseBlock(org: Oid, id: Oid): Promise<void>
// services/stay.service.ts
stayRows(org: Oid, filter: FilterQuery<IStay>, options?: { sort?: Record<string, 1 | -1>; skip?: number; limit?: number }): Promise<StayRow[]>
unpostedNights(org: Oid, stay: Oid): Promise<NightPrice[]>  // all remaining nights, uses postedNights

// B
// services/folio.service.ts: every function locks the folio itself, so A never locks one
createFolio(org: Oid, input: { reservation: Oid; stay?: Oid; type: FolioType; label: string; billTo: Partial<BillTo> }): Promise<FolioDoc>
postCharge(org: Oid, folio: Oid, input: ChargeInput, by: Oid | null): Promise<ChargeDoc>   // same uniqueKey returns the first charge
voidCharge(org: Oid, id: Oid, reason: string, by: Oid | null): Promise<void>
recordPayment(org: Oid, folio: Oid, input: { clientKey: string; kind: PaymentKind; method: PaymentMethod; amountPaise: number; reference?: string; dueFrom?: string }, by: Oid | null): Promise<PaymentDoc>
folioTotals(org: Oid, folios: Oid[]): Promise<Map<string, Totals>>
folioViews(org: Oid, filter: FilterQuery<IFolio>): Promise<Folio[]>
postedNights(org: Oid, stays: Oid[]): Promise<Map<string, string[]>>                      // dates already charged, by stay id
issueInvoice(org: Oid, folio: Oid, by: Oid | null): Promise<InvoiceDoc | null>            // null and just closed when empty; fails when balance is not 0
// services/guest.service.ts
findOrCreateGuest(org: Oid, input: { _id: Oid } | { name: string; phone?: string; email?: string; nationality?: string; gender?: string; address?: string }): Promise<GuestDoc>
guestViews(org: Oid, ids: Oid[], user: AuthUser): Promise<Guest[]>
saveIdentity(org: Oid, guest: Oid, input: { type: IdType; number: string; expiry?: string; country?: string }, by: Oid): Promise<void>
openForeignReports(org: Oid, stay: StayDoc, entries: { guest: Oid; details: ForeignInput }[]): Promise<void>
closeForeignReports(org: Oid, stay: Oid, departedAt: Date, next: { guest: Oid; text: string }[]): Promise<void>
eraseOldIds(org: Oid): Promise<number>
// services/housekeeping.service.ts
roomVacated(org: Oid, room: Oid): Promise<void>            // dirty, departure task, notify leads
rollTasks(org: Oid, from: string, to: string): Promise<void>                              // night audit step 5
// services/order.service.ts
openOrders(org: Oid, filter?: { stay?: Oid }): Promise<Order[]>
// services/report.service.ts
daySnapshot(org: Oid, date: string): Promise<DaySnapshot>
```

`ChargeInput = { stay?: Oid; roomNumber: string; businessDate: string; kind: ChargeKind; taxCode: TaxCode; description: string; parts?: { label: string; amountPaise: number }[]; qty?: number; unitPaise: number; mealPaise?: number; discountPaise?: number; rateBps?: number; uniqueKey?: string }`. When `rateBps` is given (fees, frozen nights) it is used as it is; otherwise `taxFor` picks it.
`ForeignInput` is the `foreign` object of `CheckIn`. `<Name>Doc` is `HydratedDocument<I<Name>>`, exported from the model file next to `I<Name>`. Each side may define the plain response types it needs beside its service.
Each model is defined once, in its owner's file; the other side imports it.
