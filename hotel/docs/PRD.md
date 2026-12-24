# RetelFlow Stay: product brief

A hotel management system for independent Indian hotels, guest houses and small groups with 10 to 80 rooms. Build details are in [CONTRACT.md](CONTRACT.md).

## Market, checked 24 Dec 2026

Prices come from review sites or third parties unless marked "vendor". Ask for a quote before using one in sales. "Not found" means we looked and could not confirm it.

| Product | Main modules | Price seen | Phone | Complaints in reviews |
| --- | --- | --- | --- | --- |
| [eZee Absolute](https://www.capterra.com/p/135751/eZee-Absolute/) (Yanolja) | Front desk, housekeeping, reports; sister POS and channel tools | [From $23.86 a month](https://www.capterra.com/p/135751/eZee-Absolute/); a [competitor blog](https://codingclave.com/blog/hotel-management-software-guide-india) says ₹3,500-5,000 for up to 30 rooms | Owner and staff app | [App called unfinished by a reviewer](https://www.capterra.com/p/135751/eZee-Absolute/reviews/), limited housekeeping, sync trouble |
| [Hotelogix](https://www.hotelogix.com/pricing-pms.php) | Front desk, housekeeping, booking engine | [$3.99 per room a month](https://g2.com/products/hotelogix/pricing) with minimum billing; vendor page now asks for contact | Not found | [Hidden costs, missing features by plan, hard setup](https://www.getapp.com/customer-management-software/a/hotelogix/) |
| [Stayflexi](https://www.capterra.com/p/193259/Flex-PMS/) | PMS, booking engine, channel manager | [From $40 a month](https://www.capterra.com/p/193259/Flex-PMS/pricing/); listings conflict | App exists | [App does less than desktop](https://www.getapp.com/hospitality-travel-software/a/flex-pms/), hard to correct bookings and bills |
| [Djubo](https://www.capterra.com/p/143927/Djubo/) | Front desk, sales, distribution | [From $46 a month](https://www.capterra.com/p/143927/Djubo/) | Sold as mobile | [Hard to operate](https://www.softwareadvice.com/hotel-management/djubo-profile/reviews/) (one review), slow support |
| [Little Hotelier](https://www.littlehotelier.com/pricing-plans/) | Front desk, booking engine, channels | [$39 to $179 a month](https://pricingsaas.com/companies/littlehotelier); India price unclear | App on Pro plan | None confirmed |
| [Cloudbeds](https://www.capterra.com/p/158839/Cloudbeds/) | PMS, channels, payments | By quote | Not found | [Unclear pricing, upselling](https://www.getapp.com/hospitality-travel-software/a/cloudbeds/reviews/), scripted support |
| [AsiaTech](https://www.saasworthy.com/product/asiatech) | Reservations, POS, housekeeping, channels | [About ₹2,000-5,000 a month](https://softwarefinder.com/hotel-management/asiatech-in) | Not found | [PMS less developed than its channel tool](https://softwarefinder.com/hotel-management/asiatech-in) |
| [Oracle OPERA Cloud](https://hoteltechreport.com/company/oracle-hospitality-opera) | Full enterprise suite | [From $700 a month](https://hoteltechreport.com/compare/hotelogix-vs-opera-hotels-software) | Not found | Too complex and costly for small hotels |

Review pages blocked automated reading, so complaints come from search extracts. Play Store ratings could not be confirmed.

## Gaps and what we offer

1. **Phone work is second class.** Ours starts there: a housekeeper finishes a room in two taps, and an owner reads the day in one scroll.
2. **Bills are hard to correct.** Split, move and discount before invoice, credit note after. The tax always adds up again.
3. **Indian rules are left to staff.** Tax slabs by date, prices quoted "all included", a foreigner filing list with a 24-hour clock, and ID records without photocopies.
4. **Guests call for everything.** A private link gives stay details, requests, food and the bill, with no app or login.
5. **Add-on pricing causes distrust.** We suggest one plan that includes every module. The price is still to be decided.

**Positioning:** the hotel system your staff can run from their phones, with Indian billing done right. One price, every module.

**What we must say openly:** v1 has no live OTA sync. Bookings from Booking.com, MakeMyTrip and others are typed in, so a hotel that depends on them can still oversell online. Most competitors above sell channel tools. Sell v1 first to hotels living on walk-ins, phone, WhatsApp, agents and companies. Channel sync should be the first thing after v1.

## Rules checked

| Fact | Status |
| --- | --- |
| Rooms up to ₹7,500 per unit per day: 5% without input credit since 22 Sep 2025. Above: 18% | [GST Council FAQ](https://gstcouncil.gov.in/sites/default/files/2025-09/faq.pdf) |
| No rate change at the 57th Council meeting, 8 Oct 2026 | [Practitioner FAQ, Nov 2026](https://hnallp.com/a/changes-in-the-hospitality-sector-under-gst-20-and-the-57th-gst-council-meeting-all-you-need-to-know-practical-faqs-second-edition-november-2026) |
| Restaurant: 5%; 18% at "specified premises" (a room sold above ₹7,500 last year, or declared). Extra bed counts in the room value; bundled meals follow the room rate | Same FAQ |
| Cancellation and no-show fees taxed like the room | [Circular 178/10/2022, summarised by Taxmann](https://taxmann.com/post/blog/analysis-gst-on-hotel-accomodation-services) |
| Early and late fees | Unsettled in the same article. We use the adjacent night's rate |
| Foreign and OCI guests: Form III (earlier Form C) online within 24 hours of arrival, departure within 24 hours, signed particulars kept at least one year | [Immigration and Foreigners Rules 2025, rule 17](https://www.thc.nic.in/Central%20Governmental%20Rules/Immigration%20and%20Foreigners%20Rules,%202025..pdf) |
| Aadhaar photocopies: a ban with registered offline checks was [reported as proposed on 30 Aug 2026](https://www.businesstoday.in/india/story/do-you-still-need-aadhaar-for-hotel-check-ins-heres-what-is-changing-552102-2026-08-30) | Current status not confirmed. We keep the last 4 digits only |
| DPDP: main duties start [May 2027](https://www.hoganlovells.com/en/publications/indias-digital-personal-data-protection-act-2023-brought-into-force-) | We build for it now: limited access, logged reads, automatic erasure |
| Invoice number up to 16 characters, unique per year | [Rule 46 summary](https://tallysolutions.com/gst/gst-invoice-format-mandatory-fields-rules-and-examples-for-businesses/); official text not opened |

An accountant should confirm the SAC for laundry and other services, GST on advances (not handled in v1), rounding, and state ID rules for Indian guests. Tax rates live in settings, not in code.

## Users and their day

| Person | Day | Device |
| --- | --- | --- |
| Owner | Wants occupancy, cash and problems, often from elsewhere | Phone |
| Manager | Clears exceptions, prices, staff | Both |
| Front desk | Arrivals, walk-ins, bills, calls | Desktop, phone as backup |
| Accounts | Collections, dues, GST | Desktop |
| Housekeeping lead | Assigns and inspects | Phone |
| Housekeeper | 10 to 15 rooms, one hand free | Phone |
| Maintenance | Repairs, room blocks | Phone |
| Kitchen | Orders to rooms | Tablet or phone |
| Guest | Requests, food, bill | Phone, no login |

## Scope

**In v1:** room types and rooms; seasonal and weekday rates with meal plans; reservations, groups and walk-ins; tape chart; check-in with ID; folio, split, discount, payments, tax invoice, credit note; check-out; housekeeping; maintenance with room blocking; room service and restaurant charges to the room; guest profiles; guest link; foreigner filing list; night audit; occupancy, collections, tax and receivables reports.

**Not in v1:** OTA or channel sync, public booking engine, payment gateway, door locks, automatic filing on government portals, restaurant billing for outside customers, stock and payroll, several hotels in one login (a group uses one account per hotel), hourly stays, overbooking, photo or document uploads, e-invoicing, native apps. WhatsApp sends only when a provider key exists; otherwise staff share by link.

## Permissions

C create, R read, U update, D delete. Exact meanings are in the contract.

| Resource | Owner | Manager | Desk | Accounts | HK lead | Housekeeper | Maint. | Kitchen |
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

A housekeeper sees only their own and unassigned rooms, never money or phone numbers.

## Key flows, taps from the role's home

| Flow | Taps |
| --- | --- |
| Housekeeper: clean a room | Start, Mark clean: 2 |
| Housekeeper: report a problem | Report, category, Send: 3 |
| Owner: today's numbers | 0 |
| Front desk: check in a booked, known guest | Check in, Finish: 2 |
| Front desk: walk-in | Walk-in, room, Book, Check in: 4 plus typing |
| Front desk: check-out with balance | Check out, Take payment, Finish: 3 |
| Maintenance: finish a job | Ticket, Repaired: 2 |
| Kitchen: move an order on | 1 |
| Guest: ask for towels | Towels, Send: 2 |

## Theme: the key rack

Every room is a brass key tag with a punched hole and a stamped number. Ready rooms hang on the rack. An occupied room shows an empty hook, because the guest has the key. A coloured band on the tag shows cleaning state. The rack is the front-desk home, the housekeeping board, the owner's occupancy picture, the login scene at night, and the guest sees their own tag. On check-in the tag lifts off its hook in 400ms without holding up the next step; with reduced motion it only fades.

Claret and brass, like a bellboy's uniform, on cool linen white. Claret is for actions, never for errors.

| Token | Light | Dark |
| --- | --- | --- |
| Background | `#F1F2F2` | `#24191B` |
| Surface | `#FFFFFF` | `#302326` |
| Raised | `#FAFAFA` | `#3B2C30` |
| Border | `#DCD8D9` | `#4B393D` |
| Text | `#2A1A1C` | `#F6EEEE` |
| Muted text | `#6A595C` | `#BFABAE` |
| Primary | `#7C1F32`, text `#FFFFFF` | `#EC969E`, text `#35101A` |
| Primary soft | `#F3E4E6` | `#4A2A31` |
| Brass, fill | `#C2923A`, text `#2A1A1C` | `#E0B45C`, text `#2A1A1C` |
| Brass, text | `#8A6416` | `#E0B45C` |
| Ready | `#2F6E4A` | `#7CC79A` |
| Dirty, warning | `#A65308` | `#F0A04B` |
| Cleaning | `#0E6F78` | `#6CC7CF` |
| Occupied | `#2F5D8A` | `#8FB8E0` |
| Blocked | `#5F5A60` | `#AAA2A6` |
| Danger | `#B9300A` | `#FF8A65` |

Text colours measured at 4.7:1 or better on the background. Fonts: **Rokkitt** for headings and room numbers, **Figtree** for everything else, including all money and tables.

## Risks

| Risk | Answer |
| --- | --- |
| Buyers expect OTA sync | Say it early, pick the right first customers, build it next |
| Two people sell the last room | Database rule: one record per room per night |
| Staff forget night audit | Reminder, and an optional automatic run |
| Tax rules change | Dated slabs in settings |
| No internet at the desk | v1 needs a connection; offline is later |
| ID data leaks | Encrypted numbers, no photocopies, logged access, erasure |
