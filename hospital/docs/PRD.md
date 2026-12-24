# Hospital Management System: product requirements (v1)

RetelFlow Technologies, Noida. For clinics, nursing homes and hospitals of about 5 to 100 beds. Researched 24 December 2026.

## 1. Market

Prices and ratings are as listed on the linked pages. Review samples are small, so complaints are hints, not proof. Capterra blocked direct reading, so its figures come from search excerpts, as do G2's and the other listing sites'; recheck them before using them in sales material.

| Product | Main modules | Published price | Phone use and review signals |
| --- | --- | --- | --- |
| Practo Ray | Appointments, records, billing | [FitGap](https://us.fitgap.com/products/ray-by-practo) lists ₹999 and ₹1,999 a month; [G2](https://www.g2.com/products/ray-by-practo/pricing) says no vendor price | [SpotSaaS](https://www.spotsaas.com/compare/healthie-vs-ray-by-practo): 3.6 from 3 reviews, unclear pricing noted |
| MocDoc | Full HMS, pharmacy, lab, beds | [Quote only](https://www.capterra.com/p/161290/MocDoc-HMS/) | [G2](https://www.g2.com/products/mocdoc-hms/reviews) 4.7 from 19. Reviewers mention limited customisation and needing the internet |
| KareXpert | 60+ modules ([TrustRadius](https://www.trustradius.com/compare-products/karexpert-hims)) | Quote only | iOS and Android listed; no independent reviews found |
| Halemind | Appointments, billing, beds | [Techimply](https://www.techimply.com/profile/halemind): ₹7,500 to ₹39,990 a year; [Capterra](https://www.capterra.com/p/206523/Halemind/) shows different dollar plans | Capterra: ease of use 3.5, support 3.5 |
| Eka Care | Doctor EMR, billing; pharmacy add-on ₹10,999 a year | [Own page](https://eka.care/practice-management/plan-pricing): ₹16,999 a year for 1 doctor, ₹1,00,000 for 5 doctors and 15 staff, plus GST | Page does not mention IPD |
| HealthPlix | Doctor EMR | [On request](https://www.capterra.com/p/10005728/HealthPlix/) | Capterra: value 3.3, service 3.4. [G2](https://www.g2.com/products/healthplix/reviews) 2.8 from 3, one about support |
| Bahmni | Open-source EMR, lab, billing, pharmacy, imaging | No licence fee; setup cost not found | [Bahmni Lite](https://www.thoughtworks.com/en-au/insights/blog/social-change/bahmni-lite-supporting-healthcare-where-needed-most) targets small clinics; no phone reviews found |

**Not confirmed:** Play Store review text for any product, Practo Insta, Medixcel, and current prices behind sales calls.

## 2. Gaps

Our reading of the above, to be tested with five hospitals before launch:

1. Doctor apps are strong on prescriptions but do not show IPD. Full systems hide the price.
2. No listing we found shows a phone screen built for a ward nurse's medication round.
3. Buyers cannot compare cost, as most HMS prices need a call.
4. Privacy control, such as showing who opened a chart, is not a selling point on the listings we read.

## 3. Positioning

**One hospital record that a nurse can run from her phone and the owner can reconcile every night.**
OPD, IPD, lab, pharmacy and billing in one product, for hospitals too small for an enterprise system. Publish the price openly (the user decides it).

What we offer instead: bedside doses in two taps, a patient token page with no app or login, a running IPD bill that is always up to date, allergy warnings before signing, and a log of every chart opened.

## 4. Users and their day

| User | Day | Device |
| --- | --- | --- |
| Doctor | OPD queue, ward rounds, test results | Phone |
| Nurse | Vitals, doses at fixed hours, notes, handover | Phone, one hand |
| Reception | Registration, tokens, calls, beds, admissions | Desktop |
| Billing | Counter bills, deposits, discharge bills | Desktop |
| Pharmacist | Dispensing, stock, purchases, expiry | Desktop |
| Lab technician, pathologist | Samples, results; verification | Desktop |
| Owner or admin | Collections, beds, waiting times | Phone and desktop |
| Patient or attendant | "When is my turn?" | Own phone, no login |

## 5. Scope

**In v1:** registration with UHID and duplicate check; doctors, schedules, leave; slots, walk-in tokens, live queue, public token page, waiting-room display; vitals; OPD consultation, templates, prescription; follow-up list; wards and bed board; admission, transfer, medication record, notes, discharge summary; lab orders, results, verification, report; pharmacy purchase, batches, expiry, sale, return; OPD, lab, pharmacy and IPD billing with deposits, payments, credits, refunds, GST; reports; access log; role permissions.

**Not in v1 (later):** imaging, insurance and TPA claims, ABDM and ABHA, payroll, payment gateway, patient login, patient merge, operation theatre, blood bank, offline entry, Schedule X sales. **Never:** dose suggestions, diagnosis suggestions or AI medical advice.

### Roles and permissions

C create, R read, U update, D delete. Shortened by area; CONTRACT.md section 2 is exact.

| Area | Admin | Doctor | Nurse | Reception | Billing | Pharmacist | Lab | Pathologist |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Patient identity | CRU | R | R | CRU | R | R | R | R |
| Clinical chart | none | RU own | RU current | none | none | none | none | none |
| Appointments, queue | CRU | RU own | R | CRU | R | none | none | none |
| Consultation, prescription | none | CRU own | R | none | none | R signed | none | none |
| Admission | CRU | CRU own | R | CRU | R | R | none | none |
| Medicine orders / doses | none | CRU / R | R / CRU | none | none | R / none | none | none |
| Lab results / verify | none | R | R | none | none | none | CRU / none | CRU / U |
| Stock and sales | CRU / R | R / none | R / none | none | R sales | CRU | none | none |
| Bills / refunds | CRU / C | none | none | CR / none | CRU / C | CR / none | none | none |
| Access log, settings | R / CRUD | none | none | none | none | none | none | none |

The built-in Owner role has every permission and cannot be limited; its chart views are logged too. A doctor opening someone else's patient gives a reason, gets 24 hours, and the admin is told.

## 6. Key flows

Taps from the role's home, excluding typing. These are design targets, not measurements.

| Flow | Taps |
| --- | --- |
| Doctor: call next patient | 1 |
| Doctor: repeat prescription from template, sign, call next | 4 (open, template, apply, sign) |
| Nurse: record a due dose as given | 2 (Give, confirm) |
| Nurse: vitals for a waiting patient | 3 |
| Reception: returning walk-in to token | 4 after search |
| Reception: admit to a free bed | 5 |
| Billing: collect an OPD bill | 3 |
| Pharmacist: dispense a prescription | 3 |
| Patient: see place in queue | 1 (open link) |

**OPD:** register, token, vitals, consult, hold for tests if needed, sign, pay, pharmacy, follow-up.
**IPD:** admit and deposit, doctor orders, nurse gives and records, charges collect themselves, doctor signs summary, final bill, bed to cleaning.

## 7. Theme: "Clear Ward"

Calm, bright, very legible. Petrol blue on cool linen white, like a clean ward in the morning. Not purple, not RecruitDesk's green harbour. Flat surfaces for clinical work, glass only on the top bar and dock.

| Token | Light | Dark |
| --- | --- | --- |
| Background | `#F2F6F8` | `#0E1F28` |
| Card | `#FFFFFF` | `#152B36` |
| Raised, selected | `#E2EFF4` | `#1E3A48` |
| Border | `#D0DEE5` | `#2F4F5F` |
| Text | `#12303D` | `#E6F0F4` |
| Muted text | `#4A6572` | `#9DB5C0` |
| Primary (on primary) | `#0F5E78` (`#FFFFFF`) | `#6CC3DF` (`#06222D`) |
| Danger (soft) | `#B42318` (`#FDECEA`) | `#FF9A8C` (`#3D2226`) |
| Warning, money due (soft) | `#8A5200` (`#FFF3DC`) | `#F3B95F` (`#3A2E1A`) |
| Success (soft) | `#1B6B45` (`#E4F4EB`) | `#7AD3A6` (`#17382D`) |

Text pairs were calculated at 5.7:1 or better.

**Colour rule:** red means allergy, critical result, overdue dose or a destructive action, and nothing else. State is never shown by colour alone.

**Fonts:** Red Hat Display for headings, token numbers and large figures; Atkinson Hyperlegible Next for everything else, because it separates 0/O and 1/l/I, which matters in batch numbers and doses. Body 16px on phones, tabular numbers.

**Signature: the wristband.** Every patient appears as the band they wear: a long rounded strip with a snap hole at one end, name, UHID, age and sex. Recorded allergies fill the clasp end in red with the substance in words; "Allergies not asked" shows a dashed clasp. It stays pinned while scrolling and looks the same on the bedside chart, prescription, lab screen and pharmacy counter. It is decoration and an identity check in one.

**Motion:** the band slides in and clips once (300ms). Token numbers roll when they change. Nothing pulses or loops. Reduced motion is honoured.

## 8. Patient safety and privacy

| Risk | What v1 does |
| --- | --- |
| Wrong patient | Wristband pinned on every clinical action; duplicate check at registration |
| Allergy missed | Allergies must be asked before signing; the warning needs a reason to continue. **The check is a text match against recorded allergies and can miss drug families.** The screen says so |
| Double dose | One record per scheduled dose, enforced by the database |
| Changed record | Signed notes are locked; addenda are dated and named |
| Expired medicine sold | Expired batches cannot be allocated |
| Critical result unseen | Doctor notified at entry; stays on home until marked seen |
| Staff curiosity | Role limits, reasons, access log |
| Public link leaks | Random code, first name only, ends the day after the visit |
| Message leaks | Consent needed; messages carry no health detail |
| System down | No offline mode. Hospitals need a paper fallback |

## 9. Rules we checked

| Topic | Finding | Effect |
| --- | --- | --- |
| Records | The [2002 ethics regulations](https://ijme.in/articles/the-indian-medical-council-professional-conduct-etiquette-and-ethics-regulations-2002/?galley=html) ask for inpatient records for 3 years and copies within 72 hours. The 2023 rules are [on hold](https://medicaldialogues.in/health-news/nmc/breaking-news-nmc-puts-its-controversial-registered-medical-practitioner-professional-conduct-regulations-2023-put-on-hold-116314) | Nothing clinical is deleted |
| Prescriptions | [Registration number](https://www.nmc.org.in/rules-regulations/code-of-medical-ethics-regulations-2002/) on prescriptions and receipts; generic names, legible, preferably capitals | Registration number required; generic printed in capitals |
| Medicine GST | [5%, some nil](https://gstcouncil.gov.in/sites/default/files/2025-09/faq.pdf) since 22 September 2025 | Rate per medicine |
| Care and room GST | Care is exempt. Non-ICU rooms above ₹5,000 a day: [5%](https://gstcouncil.gov.in/sites/default/files/2024-05/03_2022-ctr-eng_1.pdf) | Automatic. Tax on the full rent, and inpatient medicines as exempt, are common readings; **a CA must confirm** |
| Pharmacy | [Drugs Rules](https://cdsco.gov.in/opencms/en/Acts-and-rules/Drugs-Rules/): memo details and Schedule H1 register | Batch, expiry, prescriber, H1 report |
| DPDP | Rules [notified 14 November 2025](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf) with 18 months to comply, so about mid-May 2027 | Notice, consent flag, access log now; legal review before claiming anything |
| ABDM | No national duty found for all private clinics; [medical colleges](https://medicaldialogues.in/health-news/nmc/nmc-orders-medical-colleges-to-integrate-hmis-of-attached-hospitals-with-ayushman-bharat-digital-mission-portal-165965) are directed to integrate | Later. We are **not** ABDM integrated |
| Clinical establishments | [Uttar Pradesh](https://clinicalestablishments.mohfw.gov.in/) has adopted the central Act; states differ | Registration number on prints |

**Not confirmed:** exact pharmacy bill retention period, UP minimum standards for electronic records, current EHR standards text, AB-PMJAY plans for ABDM, and any GST change after September 2025. We claim no ABDM, NABH or DPDP compliance.

## 10. Measures of success

In three pilot hospitals: median OPD wait, share of doses recorded within an hour, share of signed prescriptions with allergies asked, daily collections matching cash and UPI, and discharge summary to bed release time.
