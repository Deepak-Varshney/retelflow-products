# Hospital v1: build contract

Server, MOBILE web and DESK web build from this file and `web/src/lib/types.ts` (called T below) at the same time. BRIEF.md rules apply. Response names in **bold** are T types; the server must return exactly those shapes. If prose and T disagree about a response shape, T wins.

Contents: 1 Conventions, 2 Resources and roles, 3 Row scope, 4 Models, 5 Endpoints, 6 Business rules, 7 Screens, 8 Navigation and ownership, 9 Demo data, 10 Limits.

## 1. Conventions

- All paths are under `/api`. All except `/public/*` use `verifyToken` and `authorize(resource, action)`. "auth" as permission means signed in only.
- Every model has `org`, `createdAt`, `updatedAt`. Not repeated below. Every index starts with `org` even when written without it. `ref X` is an ObjectId. `by` fields store `{ _id, name }` copies so history survives a renamed user.
- Lists take `page`, `limit` (default 25, max 100) and return **Paged**. Date ranges take `from`, `to` (IST days, both inclusive, max 366 days). Missing dates mean today.
- **MongoDB is standalone, so there are no transactions.** Safety comes from unique indexes, conditional single-document updates and compensating cleanup, exactly as section 6 says.
- **requestKey**: endpoints marked K need `requestKey` (UUID made by the web when the form opens, new one after success). Every model created by a K endpoint stores `requestKey` with a unique partial index `{ org, requestKey }`; credits, sale returns and stock adjustments store it on the credit row, the return row and the StockMove. A repeated key returns the first record with 200 and does nothing again.
- **version**: endpoints marked V take `version`, update with `{ _id, org, version, <allowed status> }` and `$inc: { version: 1 }`. No match: 409 "This was changed on another device. Reload to see the latest."
- Money is integer paise. Percent rates are whole numbers from `TAX_RATES`. The server calculates every price, tax and total; money sent by the web is only what was collected or a discount asked for.
- Register fixed paths (`/patients/duplicates`, `/medicines/search`, `/lab-tests/search`) before `/:id` routes.
- Error status: 400 bad input, 403 no permission or out of scope, 404 not found in this org, 409 conflict, 410 expired public link, 422 a safety rule needs an answer first.
- The base `handle` turns a duplicate key into a generic 409, so controllers catch code 11000 where this file gives a specific message.
- Common messages: "This record was not found." / "You do not have access to this patient." / "Something went wrong. Please try again."
- Nothing clinical or financial is hard deleted. Setup records are switched off with `active: false`.
- Every create, update, sign, void, cancel and refund calls `logActivity`. Summaries name the record number, never a diagnosis or a result.

## 2. Resources, actions and default roles

The base makes `owner` the first default role, with every permission, not editable. It is not a column below: owner is always CRUD, sees every chart without a reason, and is still written to the access log. Give it only to the hospital's responsible person; everyone else who runs the office gets `admin`.

Letters are Create, Read, Update, Delete. Blank means none. Base resources `users`, `roles`, `settings`, `activity` belong to admin (CRUD).

| Resource | Covers | admin | doctor | nurse | reception | billing | pharmacist | lab | pathologist |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `patients` | identity and contact | CRU | R | R | CRU | R | R | R | R |
| `clinical` | chart, allergies, conditions | | RU | RU | | | | | |
| `all-patients` | open any chart without a reason | | | | | | | | |
| `doctors` | profiles, schedules, leave | CRU | R | R | R | R | R | R | R |
| `appointments` | booking, tokens, queue | CRU | RU | R | CRU | R | | | |
| `vitals` | vitals | | CRU | CRU | | | | | |
| `consultations` | OPD notes, prescriptions, templates | | CRU | R | | | R | | |
| `admissions` | IPD stay, transfer, discharge | CRU | CRU | R | CRU | R | R | | |
| `beds` | wards and beds | CRUD | R | RU | RU | R | | | |
| `medication-orders` | inpatient medicine orders | | CRU | R | | | R | | |
| `doses` | medication administration record | | R | CRU | | | | | |
| `notes` | progress and nursing notes | | CR | CR | | | | | |
| `discharge` | discharge summary | | CRU | R | | | | | |
| `lab-orders` | ordering, sample collection | R | CRU | RU | CRU | R | | CRU | R |
| `lab-results` | entering and reading results | | R | R | | | | CRU | CRU |
| `lab-verify` | verifying and revising reports | | | | | | | | U |
| `lab-tests` | test list, prices, ranges | CRU | R | R | R | R | | RU | CRU |
| `medicines` | medicine list, stock, batches | CRU | R | R | | | CRU | | |
| `purchases` | suppliers, stock received | CR | | | | | CRU | | |
| `sales` | pharmacy sale and return | R | | | | R | CRU | | |
| `charges` | charges on OPD or running bill | CRUD | CR | CR | CR | CRUD | R | | |
| `bills` | bills | CRU | | | CR | CRU | CR | | |
| `payments` | payments and deposits | CR | | | CR | CR | CR | | |
| `refunds` | giving money back | C | | | | C | | | |
| `discounts` | discount above the hospital limit | U | | | | | | | |
| `services` | price list | CRU | R | R | R | R | | R | |
| `reports` | business reports | R | | | | R | | | |
| `stock-reports` | stock, expiry, H1 register | R | | | | | R | | |
| `access-log` | who opened which patient | R | | | | | | | |

- Admin has no clinical access by default. An owner who also practises gets a custom role with both, plus `linkedTo` a Doctor.
- `all-patients` is granted only through a custom role, for example a medical superintendent.
- Reception and billing see an order's test names, never results. `lab-orders` responses blank `results` and `clinicalNote` and set both `has*` flags to false for anyone without `lab-results:read`.

## 3. Row scope (enforced in controllers)

`services/scope.service.ts` exports `canOpenPatient(req, patientId)` and `scopeFilter(req)`.

- **Doctor** (role has `clinical:read` and `linkedTo` is a Doctor): a patient is in scope when the doctor has an uncancelled appointment with them, is `doctor` or in `coDoctors` of any admission, ordered a lab test for them, or has an AccessGrant younger than 24 hours. Queue moves and consultations: own appointments only. Admission writes: only where they are `doctor` or in `coDoctors`.
- **Nurse** (`clinical:read`, no `linkedTo`): patients with an appointment today, a current admission, or a discharge in the last 24 hours. All wards are open, because nurses cover for each other; `Ward.nurses` only decides the default list.
- **Pharmacist:** signed consultations and active inpatient medication orders only. No notes or history.
- **Lab, pathologist:** lab orders only, with the PatientBand.
- **Reception, billing, admin:** identity, visits and money, no clinical text.
- `all-patients:read` lifts the doctor and nurse limit; the owner has it. A platform superadmin passes, and is still logged. The owner can read signed notes but can write consultations, orders and summaries only when `linkedTo` a Doctor.
- Out of scope: 403 "You have not treated this patient. Give a reason to open the chart."
- PatientBand: `allergyStatus` and `allergies` are filled for roles with `clinical:read` or `sales:create`, otherwise null and []. `Patient.conditions` is [] without `clinical:read`.
- **Access log:** every successful GET marked L writes an AccessEntry (user, patient, view, reason from an active grant). Repeats by the same user, patient and view within 5 minutes are one row. If the write fails, log the error on the server and still return the record.

## 4. Models

`?` optional. Enums are the T lists. All unique indexes on optional fields are partial (`$exists: true`), and the field is **unset**, not null, when not used.

**Settings are not a model.** They live in the base `Org.settings`, typed as **HospitalSettings**: put the defaults and checks in `services/settings.service.ts` (`DEFAULT_SETTINGS`, `mergeSettings`). `registrationNo`, `drugLicenceNo`, `printHeader`, `printFooter`, `privacyNotice` strings ""; `lateGraceMinutes` 15; `maxDiscountPct` 10; `labPayFirst` false; `ipdMedicineTaxExempt` true; `expiryAlertDays` 90. Name, address, phone and `gstin` are on `Org`.

**Doctor**: `name`, `user?` ref User, `qualification`, `department`, `regNo` (required), `regCouncil` (required), `tokenCode` (2-3 capitals), `room`, `opdFeePaise`, `followUpFeePaise`, `followUpDays` 7, `slotMinutes` 10 (5-60), `schedule[{day 0-6, from, to}]`, `leaves[{date, reason}]`, `active`. Unique `{tokenCode}`, unique partial `{user}`.

**Patient**: `uhid`, `name`, `nameKey` (lowercase, letters and single spaces), `sex`, `dob?`, `ageYears?` + `ageOn?` (day the age was told), `phone` (through the base `phoneNumber()`, stored as `+91XXXXXXXXXX`), `altPhone`, `guardianName`, `address`, `city`, `pincode`, `bloodGroup?`, `allergyStatus` "not_asked", `allergies[Allergy]`, `conditions[string]`, `messageConsent` false, `noticeGivenAt?`, `requestKey?`. Unique `{uhid}`, `{requestKey}`; index `{phone}`, `{nameKey}`.

**AccessGrant**: `user`, `patient`, `reason`, `expiresAt` (TTL index). Index `{user, patient}`.

**AccessEntry**: `user`, `userName`, `roleName`, `patient`, `view`, `reason`, `bucket` (5-minute number). Unique `{user, patient, view, bucket}`; index `{patient, createdAt}`, `{createdAt}`.

**Appointment**: `patient`, `doctor`, `date`, `slot?` "HH:mm", `slotKey?` `doctor:date:slot`, `walkIn`, `tokenNo?`, `priority`, `status`, `reason`, `isFollowUp`, `feePaise`, `queueAt?` Date, `arrivedAt?`, `startedAt?`, `doneAt?`, `trackCode` (22 random base64url characters), `cancelReason`, `by`, `requestKey?`. Unique `{slotKey}`, `{doctor, date, tokenNo}`, `{requestKey}`, `{trackCode}` (global), and unique `{doctor, date}` partial on `status: "in_consult"`. Index `{date, status}`, `{patient, date}`.

**Vitals**: `patient`, `appointment?`, `admission?`, `at`, `by`, the eleven value fields in T, `note`, `voided?`. Index `{patient, at}`, `{admission, at}`.

**Consultation**: fields as T (`patient`, `doctor`, `appointment` as refs), plus `patientName`, `doctorSnapshot` (name, qualification, regNo, regCouncil at signing), `remindedAt?`. Unique `{appointment}`, partial `{rxNo}`. Index `{patient, signedAt}`, `{followUpOn}`, `{doctor, status}`.

**RxTemplate**: `doctor`, `name`, `diagnoses[]`, `items[RxItem]`, `advice`. Unique `{doctor, name}`.

**Ward**: `name`, `type`, `floor`, `ratePaise` (per patient per day), `nurses[ref User]`, `active`. Unique `{name}`.

**Bed**: `ward`, `label`, `status` "free", `note`, `admission?`. Unique `{ward, label}`; index `{status}`.

**Admission**: `ipdNo`, `patient`, `activeKey?` (patient id while not discharged), `doctor`, `coDoctors[]`, `ward`, `bed`, `appointment?`, `admittedAt`, `dischargedAt?`, `status`, `reason`, `provisionalDiagnosis`, `attendant{name, phone, relation}`, `stays[{bed, bedLabel, ward, wardName, wardType, ratePaise, from, to?}]`, `dischargeType?`, `dueReason`, `finalBill?`, `depositPaise` 0, `postedPayments[]`, `requestKey?`. Unique `{ipdNo}`, partial `{activeKey}`, `{requestKey}`. Index `{status}`, `{doctor, status}`.

**MedicationOrder**: as T, plus `patient`, `allergyAck?`. Index `{admission, status}`.

**Dose**: `order`, `admission`, `patient`, `date`, `time?`, `slotKey?` `order:date:time` (or `order:requestKey` when as needed), `status`, `givenAt`, `by`, `note`, `voided?`. Unique partial `{slotKey}`. Index `{admission, date}`.

**ProgressNote**: `admission`, `patient`, `kind`, `text`, `by`, `addenda[]`. Index `{admission, createdAt}`.

**DischargeSummary**: as T, plus `patient`. Unique `{admission}`.

**LabTest**: as T. Unique `{code}`. Parameter `key` is unique within the test.

**LabOrder**: `orderNo`, `patient`, `doctor?`, `referredBy`, `appointment?`, `admission?`, `priority`, `clinicalNote`, `status`, `tests[{test, name, sampleType, pricePaise, results[LabResult]}]`, `sampleNo?`, stage times and `by` fields as T, `seenAt?`, `seenBy?`, `comment`, `revisions[{reason, by, at, before}]`, `version` 0, `requestKey?`. Unique `{orderNo}`, `{sampleNo}`, `{requestKey}`. Index `{status, createdAt}`, `{patient, createdAt}`, `{doctor, seenAt}`.

**Medicine**: as T without `stockUnits` and `nearestExpiry` (calculated from unexpired batches). Unique `{name, strength, form, manufacturer}`; index `{generic}`.

**Batch**: `medicine`, `batchNo`, `expiry` (last day of the printed month), `qtyUnits` (min 0), `packMrpPaise`, `packCostPaise`, `unitsPerPack`, `receivedAt`, `postedRefs[string]`. Unique `{medicine, batchNo, expiry, packMrpPaise}`; index `{medicine, expiry}`.

**StockMove**: `medicine`, `batch`, `batchNo`, `kind`, `units` (signed), `reference`, `reason`, `by`. Index `{medicine, createdAt}`.

**Supplier**: as T. Unique `{name}`.

**Purchase**: as T with refs, plus `posted` boolean, `requestKey?`. Unique `{supplier, invoiceNo}`, `{purchaseNo}`, `{requestKey}`.

**Sale**: as T with refs, plus `state` "pending" / "posted" / "failed", `prescriberAddress`, per-line `batch`, `returns[{requestKey, lines[{line, units, restock}], reason, by, at}]`, `requestKey?`. Unique `{saleNo}`, `{requestKey}`; index `{consultation}`, `{createdAt}`.

**Service**: as T. Unique `{code}`.

**Charge**: as T, plus `appointment?`, `labOrder?`, `sale?`, `service?`, `doctor?`, `bill?`, `refKey?`. Unique partial `{refKey}`. Index `{patient, status}`, `{admission, status}`, `{bill}`.

**Bill**: as T with refs (`payState` calculated), plus `lines[].charge?`, `appointment?`, `doctor?`, `finalKey?` (admission id while not cancelled), `postedPayments[]`, `requestKey?`. Unique `{billNo}`, `{finalKey}`, `{requestKey}`. Index `{date}`, `{patient, createdAt}`, `{balancePaise}`.

**Payment**: `receiptNo`, `kind`, `status`, `mode`, `amountPaise` (> 0), `reference`, `reason`, `patient?`, `patientName`, `bill?`, `admission?`, `by`, `at`, `requestKey`. Unique `{receiptNo}`, `{requestKey}`. Index `{at, status}`, `{bill}`, `{admission}`.

Numbers through `nextNumber`: UHID `UH000123`, IPD `IP-000045`, prescription `RX-`, lab order `LB-`, sample `S-`, sale `PH-`, purchase `PU-`, bill `B-`, receipt `R-`, credit `CN-`. Gaps are allowed, repeats are not.

## 5. Endpoints

### Public (no login; 60 requests a minute per IP; `Cache-Control: no-store`)
| Method and path | Returns | Rules |
| --- | --- | --- |
| GET `/public/token/:code` | **PublicTokenStatus** | 404 "This link is not valid." After the day after the visit: 410 "This visit is over." No surname, age, phone, reason or fee. |
| GET `/public/display/:code` | **PublicDisplay** | `code` is `Org.slug`. Token labels only, never patient names. |

### Homes (one per role)
| Path | Returns | Permission |
| --- | --- | --- |
| GET `/home/doctor` | **DoctorHome** | consultations read, needs `linkedTo` doctor, else 403 "Your login is not linked to a doctor profile. Ask your admin." |
| GET `/home/nurse` `?ward=` | **NurseHome** | doses read. Default: wards listing this nurse, otherwise all |
| GET `/home/reception` | **ReceptionHome** | appointments create |
| GET `/home/billing` | **BillingHome** | bills read |
| GET `/home/pharmacy` | **PharmacyHome** | sales create |
| GET `/home/lab` | **LabHome** | lab-results read |
| GET `/home/admin` | **AdminHome** | reports read |

### Setup
Hospital settings use the base `GET /org` and `PATCH /org { settings }`.

| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/doctors` | `active`, `q` | **Paged Doctor** | doctors read |
| GET `/doctors/:id` | | **Doctor** | doctors read |
| POST `/doctors`, PATCH `/doctors/:id` | Doctor fields, `user` id or null | **Doctor** | doctors create / update. Also sets or clears `User.linkedTo`. 409 "This token code is already used by another doctor." |
| PUT `/doctors/:id/leaves` | `{ leaves }` | **Doctor** | doctors update. Booked patients stay booked; response message gives the count to call |
| GET `/doctors/:id/slots` | `date` | **SlotDay** | appointments read |
| GET `/services`, POST, PATCH `/services/:id` | `q`, `group`, `active`; Service fields | **Paged Service** / **Service** | services read / create / update |
| GET `/wards` | | **Ward[]** | beds read |
| POST `/wards`, PATCH `/wards/:id` | `name, type, floor, ratePaise, nurses[], active` | **Ward** | beds create / update+settings update. A new rate applies to stays that start later |
| POST `/wards/:id/beds` | `{ labels: string[] }` (max 50) | **Bed[]** | beds create |
| GET `/beds/board` | `ward` | **WardBoard** | beds read. `occupant` null without `admissions:read` |
| PATCH `/beds/:id` | `{ status?, note?, label? }` | **Bed** | beds update |
| DELETE `/beds/:id` | | `{ _id }` | beds delete. Only when free and never used: 409 "This bed has history. Block it instead." |

### Patients
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/patients` | `q` (name, phone, UHID), `page` | **Paged PatientRow** | patients read. Doctor without `q`: own patients. With `q` (min 3 characters): all, others `restricted: true` with phone masked to last 4 |
| GET `/patients/duplicates` | `name`, `phone`, `dob`, `ageYears` | **DuplicateMatch[]** | patients create |
| POST `/patients` K | `name, sex, dob` or `ageYears, phone, ...`, `confirmDuplicate?` | **Patient** | patients create. 409 "A similar patient already exists. Check before creating a new record." |
| GET `/patients/:id` | | **PatientDesk** | patients read plus appointments create or bills read. Scope: no clinical text |
| PATCH `/patients/:id` | identity fields, `messageConsent` | **Patient** | patients update. UHID never changes |
| PATCH `/patients/:id/allergies` | `{ allergyStatus, allergies }` | **Patient** | clinical update, scope. `listed` needs 1 or more; other values clear the list |
| PATCH `/patients/:id/conditions` | `{ conditions }` | **Patient** | clinical update, scope |
| GET `/patients/:id/chart` L | `before?` (load older) | **PatientChart** | clinical read, scope. 50 entries a page, newest first |
| POST `/patients/:id/access` | `{ reason }` min 5 characters | `{ expiresAt }` | clinical read. Notifies users with `access-log:read` |

### Appointments and queue
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/appointments` | `from, to, doctor, status, q` | **Paged AppointmentRow** | appointments read. Doctor: own |
| GET `/appointments/:id` | | **AppointmentRow** | appointments read. Doctor: own |
| POST `/appointments` K | `{ patient, doctor, date, slot?, walkIn, priority, reason }` | **AppointmentRow** | appointments create. Rules 6.1, 6.2 |
| PATCH `/appointments/:id` | `{ date?, slot?, doctor?, priority?, reason? }` | **AppointmentRow** | appointments update. Move only while `booked` |
| POST `/appointments/:id/move` | `{ move: QueueMove, reason? }` | **AppointmentRow** | appointments update. Doctor: own, and not `check_in`, `cancel`, `no_show` |
| POST `/queue/:doctorId/next` | | **AppointmentRow** | appointments update. Doctor: own. 409 "No one is waiting." |
| GET `/queue` | `date`, `doctor` | **QueueBoard** | appointments read. Doctor: own |
| GET `/follow-ups` | `from, to` | **FollowUpDue[]** | appointments create |
| POST `/follow-ups/:consultationId/remind` | | **FollowUpDue** | appointments create. Needs consent; once a day |

### Vitals, consultation, prescription
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| POST `/vitals` K | `{ patient, appointment?, admission?, values..., note }` at least one value | **Vitals** | vitals create, scope |
| POST `/vitals/:id/void` | `{ reason }` | **Vitals** | vitals update. Author within 24 h, or a doctor in scope |
| GET `/appointments/:id/consult` L | | **ConsultScreen** | consultations read + clinical read, own. Creates the draft if missing. Opening does not change the queue status; `drafts` on the doctor home lists only drafts with content from earlier days or on hold |
| PATCH `/consultations/:id` V | any clinical field of Consultation | **Consultation** | consultations update, own, draft only. 409 "This prescription is signed. Add an addendum instead." |
| POST `/allergy-check` | `{ patient, items: [{ medicine?, name }] }` | **AllergyCheck** | consultations or medication-orders create |
| POST `/consultations/:id/sign` V | `{ allergyAck?: { reason } }` | **Consultation** | consultations update, own. Rule 6.4 |
| POST `/consultations/:id/addenda` | `{ text }` | **Consultation** | consultations update, own, signed only |
| GET `/consultations/:id/print` L | | **PrescriptionPrint** | consultations read, scope, signed only. `privateNote` always "" |
| GET, POST `/rx-templates`; PATCH, DELETE `/rx-templates/:id` | RxTemplate fields | **RxTemplate[]** / **RxTemplate** | consultations create. Own only |
| GET `/medicines/search` | `q` min 2 characters | **MedicineOption[]** (max 20) | medicines read |

### Admissions
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/admissions` | `status, ward, doctor, q, from, to` | **Paged AdmissionRow** | admissions read. Doctor: own |
| POST `/admissions` K | `{ patient, doctor, coDoctors, bed, appointment?, reason, provisionalDiagnosis, attendant }` | **Admission** | admissions create. Rule 6.5 |
| GET `/admissions/:id` | | **Admission** | admissions read. `provisionalDiagnosis` "" without clinical read |
| PATCH `/admissions/:id` | `{ doctor?, coDoctors?, attendant?, provisionalDiagnosis? }` | **Admission** | admissions update. Diagnosis needs clinical update |
| POST `/admissions/:id/transfer` | `{ bed, reason }` | **Admission** | admissions update |
| GET `/admissions/:id/bedside` L | `date` | **BedsideChart** | clinical read, scope. Last 72 h of vitals and notes; doses and slots for `date` |
| GET `/rounds` | `ward`, `mine` | **RoundCard[]** | clinical read. Doctor: own |
| POST `/admissions/:id/notes` K | `{ text }` | **ProgressNote** | notes create, scope. Final on save; kind from role |
| POST `/notes/:id/addenda` | `{ text }` | **ProgressNote** | notes create, scope |
| GET `/admissions/:id/medication-orders` | | **MedicationOrder[]** (active only) | medication-orders read. Doctor and nurse: scope. Used by the pharmacy sale screen |
| POST `/admissions/:id/medication-orders` K | order fields, `allergyAck?` | **MedicationOrder** | medication-orders create, own admission |
| POST `/medication-orders/:id/stop` | `{ reason }` | **MedicationOrder** | medication-orders update, own admission. No edit: stop and order again |
| POST `/medication-orders/:id/doses` | `{ date, time?, status, givenAt, note, requestKey? }` | **Dose** | doses create, scope. Rule 6.6 |
| POST `/doses/:id/void` | `{ reason }` | **Dose** | doses update. Author within 24 h |
| GET `/admissions/:id/discharge` L | | **DischargeSummary** | discharge read, scope. A doctor's first read creates the draft; others 404 |
| PATCH `/admissions/:id/discharge` V | summary fields | **DischargeSummary** | discharge update, own admission, draft only |
| POST `/admissions/:id/discharge/sign` V | `{ allergyAck? }` | **DischargeSummary** | discharge update, own admission. Admission becomes `discharge_ready` |
| POST `/admissions/:id/discharge/addenda` | `{ text }` | **DischargeSummary** | discharge update, signed only |
| GET `/admissions/:id/discharge/print` L | | **DischargePrint** | discharge read, scope, signed only |
| POST `/admissions/:id/leave` | `{ dueReason? }` | **Admission** | admissions update. Rule 6.7 |

### Lab
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/lab-tests` | `q, active` | **Paged LabTest** | lab-tests read |
| GET `/lab-tests/search` | `q` | **LabTestOption[]** (max 20) | lab-tests read |
| GET `/lab-tests/:id` | | **LabTest** | lab-tests read |
| POST `/lab-tests`, PATCH `/lab-tests/:id` | LabTest fields | **LabTest** | lab-tests create / update. Old orders keep their copied ranges |
| GET `/lab-orders` | `status, priority, patient, admission, from, to, q, unseen` | **Paged LabOrder** | lab-orders read. Doctor and nurse: scope |
| POST `/lab-orders` K | `{ patient, doctor?, referredBy?, appointment?, admission?, tests: id[], priority, clinicalNote }` | **LabOrder** | lab-orders create, scope for doctor |
| GET `/lab-orders/:id` L | | **LabOrder** | lab-results read, scope |
| POST `/lab-orders/:id/collect` | | **LabOrder** | lab-orders update. `labPayFirst` and unpaid OPD: 409 "Collect payment before the sample." |
| PATCH `/lab-orders/:id/results` V | `{ results: [{ test, key, value }], comment, final: boolean }` | **LabOrder** | lab-results update. From `collected` or `resulted`. `final` makes it `resulted` |
| POST `/lab-orders/:id/verify` V | | **LabOrder** | lab-verify update |
| POST `/lab-orders/:id/revise` V | `{ results, comment, reason }` | **LabOrder** | lab-verify update, verified only |
| POST `/lab-orders/:id/cancel` | `{ reason }` | **LabOrder** | lab-orders update. Only before collection. Doctor: own orders |
| POST `/lab-orders/:id/seen` | | **LabOrder** | lab-results read, ordering doctor |
| GET `/lab-orders/:id/print` L | | **LabReportPrint** | lab-results read, scope, verified only: 409 "This report is not verified yet." |

### Pharmacy
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/medicines` | `q, filter: StockFilter, active` | **Paged Medicine** | medicines read |
| GET `/medicines/:id` | | **MedicineDetail** (last 100 moves) | medicines read + purchases read |
| POST `/medicines`, PATCH `/medicines/:id` | Medicine fields | **Medicine** | medicines create / update. `unitsPerPack` is fixed once a batch exists |
| POST `/batches/:id/adjust` K | `{ units (signed), kind: "adjust" or "expired", reason }` | **Batch** | medicines update |
| GET `/suppliers`, POST, PATCH `/suppliers/:id` | Supplier fields | **Paged Supplier** / **Supplier** | purchases read / create / update |
| GET `/purchases`, GET `/purchases/:id` | `supplier, from, to` | **Paged Purchase** / **Purchase** | purchases read |
| POST `/purchases` K | `{ supplier, invoiceNo, invoiceOn, lines }` | **Purchase** | purchases create. 409 "This supplier invoice is already entered." |
| GET `/prescriptions/to-dispense` | `q`, `date` | **PrescriptionToDispense[]** | sales create |
| GET `/sales`, GET `/sales/:id` | `from, to, q` | **Paged Sale** / **Sale** | sales read |
| POST `/sales` K | `{ patient?, customerName, customerPhone, prescriberName, prescriberAddress, consultation?, admission?, lines: [{ medicine, units, batch?, discountPaise }], payment?: { mode, amountPaise, reference } }` | **Sale** | sales create. Rule 6.9 |
| POST `/sales/:id/return` K | `{ lines: [{ line, units, restock }], reason }` | **Sale** | sales update |

### Billing
| Method and path | Body / query | Returns | Permission |
| --- | --- | --- | --- |
| GET `/charges` | `patient, admission, status` | **Charge[]** | charges read |
| POST `/charges` K | `{ patient, admission?, service, qty, doctor?, date? }` | **Charge** | charges create. Price comes from the Service |
| POST `/charges/:id/cancel` | `{ reason }` | **Charge** | charges delete. Open `service` charges only |
| GET `/bills` | `kind, state: PayState, q, from, to` | **Paged BillRow** | bills read |
| GET `/bills/:id` | | **Bill** | bills read |
| GET `/bills/:id/print` | | **BillPrint** | bills read |
| POST `/bills` K | `{ patient, charges: id[], services: [{ service, qty }], discountPaise, discountReason, payment? }` | **Bill** | bills create. OPD and lab |
| GET `/admissions/:id/running-bill` | | **RunningBill** | bills read, or admissions create |
| POST `/admissions/:id/final-bill` K | `{ discountPaise, discountReason }` | **Bill** | bills create + bills update |
| POST `/bills/:id/credit` K | `{ lines: [{ line, qty }], reason }` | **Bill** | bills update. OPD and lab bills only |
| POST `/bills/:id/cancel` | `{ reason }` | **Bill** | bills update. Not pharmacy: "Use a sale return for pharmacy bills." |
| GET `/payments` | `kind, mode, status, user, from, to` | **Paged Payment** | payments read |
| GET `/payments/:id/print` | | **ReceiptPrint** | payments read |
| POST `/payments` K | `{ bill or admission, mode, amountPaise, reference }` | **Payment** | payments create. With `admission` it is a deposit |
| POST `/refunds` K | `{ bill or admission, mode, amountPaise, reference, reason }` | **Payment** | refunds create |

### Reports (all take `from, to`)
`/reports/collections` **CollectionReport** (reports or payments read; without `reports:read`, own entries only), `/reports/revenue` **RevenueReport**, `/reports/opd` **OpdReport**, `/reports/occupancy` **OccupancyReport** (reports read), `/reports/stock` **StockReport** and `/reports/h1` **Paged H1Entry** (stock-reports read), `/access-log` **Paged AccessEntry** with `patient, user, withReason` (access-log read). All GET.

## 6. Business rules

**6.1 Slots.** Slots come from `schedule` for that weekday, stepping by `slotMinutes` while the slot ends inside the block; none on leave. Book up to 60 days ahead, never in the past. Insert with `slotKey`; a duplicate key error is 409 "This slot was just taken. Pick another." Cancel, no-show and moving unset or replace `slotKey` in the same update as the status. When moving to a taken slot, the old one stays.

**6.2 Tokens and fee.** A token is given on `check_in`, or at once for a walk-in, and only for today: `nextNumber(org, "token:" + doctor + ":" + date)`. Set it with a condition on `status: "booked"`, so two desks cannot check in one person twice. Label is `tokenCode-number`. Fee is `followUpFeePaise` when the same doctor has a `done` visit within `followUpDays`, otherwise `opdFeePaise`. Check-in upserts a Charge with refKey `opd:<appointment>` (none if the fee is 0). Cancelling cancels it while it is open. A second active appointment for the same patient, doctor and day is 409 "This patient already has a visit with this doctor today."

**6.3 Queue.** `waiting` is sorted by emergency first, then `queueAt`, then `tokenNo`. `queueAt` is the slot time if the patient arrived by slot + `lateGraceMinutes`, otherwise arrival time. Senior subtracts 15 minutes from `queueAt`.

| Move | From | To | Note |
| --- | --- | --- | --- |
| check_in | booked | waiting | token given |
| call | waiting | in_consult | this patient, out of turn |
| hold | in_consult | on_hold | "Sent for tests" |
| resume | on_hold | waiting | `queueAt` kept, so they are near the front |
| skip | waiting | skipped | did not answer |
| recall | skipped | waiting | `queueAt` = now |
| cancel | booked, waiting, skipped, on_hold | cancelled | reason needed |
| no_show | booked, skipped | no_show | |

`done` is set only by signing. Moves are conditional updates; a wrong starting status is 409 "This patient's status has changed. Refresh the queue." One `in_consult` per doctor per day is guaranteed by the unique index: 409 "Finish or hold the current patient first." `next` takes the first waiting patient and tries the following one if another device took them (5 tries).

**6.4 Consultation and allergies.** The check compares each allergy substance with the medicine's name, generic and `allergyGroups`, as whole words, ignoring case and punctuation. It is a text match only. The UI always says "Matches recorded allergies only", and never says "safe".
- Signing order: (1) needs a diagnosis or a complaint, and every item needs name, dose and frequency; (2) `not_asked` with items: 422 "Ask about allergies before signing."; (3) warnings without `allergyAck.reason`: 422 "This prescription has an allergy warning. Review it before signing."; (4) set signed with `rxNo` and `doctorSnapshot` conditionally on draft; (5) appointment to `done` from `in_consult` or `on_hold`. If (5) was missed, calling sign again finishes it and returns the signed record.
- The server repeats the check at signing, whatever the web did. Signed records are never edited; addenda are append-only. The same check applies to medication orders and discharge medicines.
- The software never fills a dose, frequency or diagnosis. Only the doctor's own template or their "Repeat last prescription" does, and the result stays an editable draft.

**6.5 Beds.** Admit: claim the bed with `findOneAndUpdate({ _id, status: "free" }, { status: "occupied", admission: newId })`, no match is 409 "This bed is no longer free. Pick another."; then insert the Admission with that `newId` and `activeKey`. If the insert fails, free the bed where `admission: newId`. A duplicate `activeKey` is 409 "This patient is already admitted." Transfer: claim the new bed, update the admission conditionally on the old bed (close the stay, open the new one), release the new bed if that fails, then set the old bed to `cleaning`. Manual status changes: cleaning to free, free to blocked and back. `occupied` can be cleared by hand only if its admission is missing or discharged.

**6.6 Medication record.** Slots are calculated from active orders for the date, never stored. `due` runs from 60 minutes before to 60 minutes after the scheduled time, then `overdue`; a dose given early or late is still recordable. `givenAt` cannot be in the future or over 24 hours old. `held`, `refused` and `missed` need a note. A second record for a slot is 409 "This dose is already recorded by <name>." and the web refreshes. Voiding unsets `slotKey`. Stopping an order hides later slots and keeps history. No inventory is deducted here.

**6.7 Discharge.** Order: signed summary (`discharge_ready`), final bill, then `leave`. `leave` needs both signed summary and final bill. An unpaid balance never blocks leaving; it needs `dueReason` and is reported. Then set `discharged`, `dischargedAt`, close the stay, unset `activeKey`, active medication orders to stopped ("Discharged"), bed to `cleaning`. Repeating the call finishes missed steps.

**6.8 IPD running bill.** Bed days: one per IST date, for the bed held at the end of that date (or now, for today), at the rate saved in that stay. The day of discharge is not charged, except that a same-day stay is one day. Room tax is 5% on the full day rate when `ratePaise > 500000` and the ward type is not `icu`, `ccu`, `iccu` or `nicu`. No tax is added anywhere when `Org.gstin` is empty; for pharmacy the MRP then stays the price with tax shown as 0.
Final bill, in this order so it can be retried: (1) set `Admission.finalBill = newBillId` where it is empty and status is `discharge_ready`; new charges are refused from now on; (2) upsert bed-day charges with refKey `bed:<admission>:<date>`; (3) `updateMany` open charges to `billed` with this bill id; (4) build the Bill from charges carrying that id; (5) move the deposit, up to the total, conditionally and once, using the bill id in `postedPayments`. A retry with `finalBill` set but no Bill continues with the same id. Leftover deposit stays on the admission and can be refunded.
Any code inserting an IPD charge re-reads `finalBill` afterwards: if set, it cancels its charge while still open and returns 409 "The final bill is already made. Cancel it to add charges."

**6.9 Pharmacy.** Units, not packs, are the stock figure. Line total is `round(packMrpPaise * units / unitsPerPack) - discount`, tax included; taxable is `round(total * 100 / (100 + rate))`.
- Allocation is first expiry first out over batches with `expiry >= today`; one requested line may become several. A chosen `batch` must have the stock and be unexpired.
- Order: insert Sale `pending` with allocations; take each with `{ _id, qtyUnits: { $gte: n }, postedRefs: { $ne: saleLineId } }`, `$inc` and `$push`; a miss re-allocates that line (5 tries). On failure put back what was taken, mark `failed`, 409 "Only <n> units of <medicine> are left." Then write StockMoves and mark `posted`. A retry with the same key resumes a pending sale. `postedRefs` keeps the latest 500.
- Outpatient or walk-in: creates a pharmacy Bill and optional payment. Inpatient: one Charge per line (refKey `sale:<line>`), tax 0 when `ipdMedicineTaxExempt`, no Bill, `payment` refused.
- Schedule H and H1 need a `consultation`, an `admission` or a prescriber name with address, and a customer name. Schedule X is refused in v1: "Schedule X medicines are not supported. Use your manual register."
- Dispensing from a prescription prefills matched medicines, never quantities the doctor did not give. `dispensed` is true once any posted sale has the consultation.
- Return: `units <= units - returnedUnits`, conditional update. Restock only when chosen and the batch is unexpired. Credits the bill, or adds a negative Charge (refused after the final bill). A pharmacist without `refunds:create` sends the customer to billing for the money.
- Purchase: insert with `posted: false`, upsert batches with the purchase line id in `postedRefs`, then `posted: true`; the same key resumes. Units are `(packs + freePacks) * unitsPerPack`. Expiry must be in the future.

**6.10 Lab.** `ordered > collected > resulted > verified`. Test name, price, parameters and the range for the patient's sex and age are copied into the order when it is created (exact sex before `any`). Flags compare numbers with the copied range: critical limits first, then low or high; text and choice results have no flag. Creating an order inserts Charges with refKey `lab:<order>:<test>`; cancelling cancels the open ones.
`final` needs every value filled, or "Not done". A critical flag at `final` notifies the ordering doctor at once and the primary doctor for inpatients, before verification, marked "Not verified". Verification sets the report and notifies the doctor. Doctors see `resulted` values labelled "Not verified"; only verified reports print. Whoever entered the results may verify only if they hold `lab-verify`. A revision needs a reason, keeps the old values in `revisions`, prints "Revised", clears `seenAt` and notifies again.

**6.11 Bills and money.** One definition: `balancePaise = totalPaise - creditedPaise - (paidPaise - refundedPaise)`. Positive is due, negative is to be refunded, and every write changes it in the same update as its parts.
- Lines: `taxable = unit * qty - discount`, tax added (pharmacy is tax inclusive). Bill discount is spread over lines by value before tax, the last line takes the remainder. CGST and SGST are half each (odd paisa to CGST). The total rounds to the nearest rupee through `roundOffPaise`. Lines + round-off must equal the total.
- Discount above `maxDiscountPct` needs `discounts:update`: 403 "This discount needs approval from an admin." A discount always needs a reason.
- `POST /bills` claims charges with `updateMany({ _id in, status: "open" }, { status: "billed", bill })`. If fewer match, release and 409 "Some charges were already billed. Refresh the patient."
- Payment: insert `pending` with requestKey; then update the bill with `{ status: "issued", balancePaise: { $gte: amount }, postedPayments: { $ne: paymentId } }`; then mark `posted`. No match, and not already in `postedPayments`: mark `failed`, 409 "The amount is more than the balance." A retry resumes the same payment. Deposits do the same on the admission (not after the final bill). Refunds need `balancePaise <= -amount` on a bill, or `depositPaise >= amount` on an admission: 409 "Only <amount> can be refunded."
- Optional `payment` inside a bill or sale uses the parent key plus ":pay". If only the payment fails, the bill stays and is returned unpaid.
- Credit: never above `qty - creditedQty`; crediting everything also credits the round-off. Money is given back only through `/refunds`.
- Cancel: credits the whole bill. OPD and lab charges become cancelled. For IPD, only before `leave`: charges reopen (bed days are cancelled and rebuilt), the applied deposit returns to the admission, and `finalKey` and `Admission.finalBill` are unset.
- Collections count `posted` payments by IST day of `at`. `depositAppliedPaise` is not new money and is never counted again.

**6.12 Patients.** Duplicate match: same phone and (same first word of the name, or same date of birth), or same `nameKey` and age within 2 years. Families share phones, so phone alone is only shown, never blocked. Age is worked out from `dob`, or `ageYears` plus years since `ageOn`.

**6.13 Messages.** Only when `messageConsent` is true, through `sendMessage`: token link after check-in, booking confirmation, follow-up reminder. Text carries hospital, doctor, date and link. Never a diagnosis, department, medicine, test or result.

## 7. Screens

Every detail and home page uses LiveRefresh where marked R. Print pages use Letterhead and PrintButton, A4 unless noted, and have no app shell.

### MOBILE engineer (phone first, also good on desktop)
| Route | Roles | Data | Contents |
| --- | --- | --- | --- |
| `/login` | all | base | Look only, base logic. Email or phone |
| `/doctor` R | doctor | home/doctor | Current token large, "Call next" in thumb reach, waiting list with skip/hold, inpatients, unseen results, unsigned drafts |
| `/doctor/consult/[appointmentId]` | doctor | consult, medicines/search, lab-tests/search, rx-templates, allergy-check | Wristband pinned. Sections: History, Findings, Diagnosis, Medicines, Tests, Follow-up. Autosave drafts. Sticky bar: Hold, Sign and call next. Allergy sheet blocks signing until answered |
| `/doctor/rounds` R | doctor | rounds | Own inpatients by ward |
| `/doctor/results` R | doctor | lab-orders?unseen | Critical first, mark as seen |
| `/doctor/templates` | doctor | rx-templates | Create, edit, delete own templates |
| `/nurse` R | nurse | home/nurse | Overdue and due doses first, then rounds, then OPD vitals. Ward switch |
| `/nurse/vitals` R | nurse | home/nurse | OPD patients without vitals; numeric keypad sheet, save and next |
| `/chart` | doctor, nurse | patients | Search; restricted rows ask for a reason |
| `/chart/[patientId]` | doctor, nurse | patients/:id/chart | Wristband, allergies and conditions edit, vitals trend, timeline |
| `/bedside/[admissionId]` R | doctor, nurse | admissions/:id/bedside | Tabs: Now, Medicines, Vitals, Notes, Tests. Nurse: record dose, vitals, note, add service charge. Doctor: order or stop medicine, order test, note, transfer |
| `/bedside/[admissionId]/discharge` | doctor (nurse reads) | admissions/:id/discharge | Summary editor, sign, addendum |
| `/t/[code]` R (15 s) | public | public/token | Own token, now serving, people ahead, room, rough wait. Works at 320px on slow data |
| `/display/[code]` R (10 s) | public | public/display | Waiting-room TV, 16:9, token numbers only |
| `/print/prescription/[consultationId]` | doctor, nurse | consultations/:id/print | Registration number, generic names in capitals, addenda dated |
| `/print/discharge/[admissionId]` | doctor, nurse | discharge/print | |

### DESK engineer (dense, fast, keyboard friendly, also works on a phone)
| Route | Roles | Data | Contents |
| --- | --- | --- | --- |
| `/reception` R | reception | home/reception | All doctor queues, New walk-in, check in, beds, follow-ups due, ready to discharge |
| `/patients` | desk roles | patients | Search |
| `/patients/new` | reception | duplicates, POST patients | One screen, matches appear while typing, then "Give token" or "Admit" |
| `/patients/[id]` | reception, billing, admin | patients/:id | Details, visits, admissions, bills. No clinical text |
| `/appointments` | reception, admin | appointments, slots | Day list and slot booking sheet |
| `/beds` R | reception, nurse, admin | beds/board | Ward and bed board, status changes |
| `/admissions` | reception, billing, admin | admissions | List and filters |
| `/admissions/new` | reception, admin | patients, doctors, beds/board | Pick patient, doctor, free bed, attendant, deposit |
| `/admissions/[id]` | reception, billing, admin | admission, running-bill | Stay, transfer, charges, deposits, final bill, discharge checklist |
| `/billing` R | billing | home/billing | Patients with open charges, dues, ready to bill, payments needing a check |
| `/billing/new` | billing, reception | charges, services | Counter bill: patient, charges, services, discount, payment in one screen |
| `/bills`, `/bills/[id]` | billing, reception, admin | bills | List; detail with pay, credit, refund, cancel |
| `/payments` | billing, admin | payments | Receipts, deposits, refunds |
| `/pharmacy` R | pharmacist | home/pharmacy | Prescriptions to dispense, low, expiring |
| `/pharmacy/sale` | pharmacist | medicines, prescriptions/to-dispense, medication-orders, sales | Counter sale. `?rx=` and `?admission=` prefill. Batch and expiry visible |
| `/pharmacy/sales`, `/pharmacy/sales/[id]` | pharmacist, admin | sales | List; detail with return |
| `/pharmacy/stock`, `/pharmacy/stock/[id]` | pharmacist, admin | medicines | Filters; batches, moves, adjust |
| `/pharmacy/purchases`, `/pharmacy/purchases/new` | pharmacist, admin | purchases, suppliers | List with suppliers; invoice entry |
| `/lab` R | lab | home/lab | Collect, enter results |
| `/lab/verify` R | pathologist | home/lab | To verify, critical first |
| `/lab/orders` | lab, pathologist, reception | lab-orders | List and new order for walk-ins |
| `/lab/orders/[id]` | lab, pathologist | lab-orders/:id | Collect, results grid (Enter moves down), verify, revise |
| `/lab/tests` | lab, pathologist, admin | lab-tests | Tests, parameters, ranges |
| `/admin` R | admin | home/admin | Today, beds, trends, attention list |
| `/doctors`, `/doctors/[id]` | admin | doctors | Profile, login link, schedule, leave, fees |
| `/wards` | admin | wards | Wards, rates, beds, nurses |
| `/services` | admin | services | Price list |
| `/settings` (section only) | admin | org | Fill in the base stub `components/settings/product-settings.tsx`: licence numbers, print text, limits, waiting-room display link (`/display/<org.slug>`). Save with the base `saveSettings` |
| `/reports` | admin, billing | reports/* | Tabs: Collections, Revenue and tax, OPD, Occupancy |
| `/pharmacy/reports` | admin, pharmacist | reports/stock, reports/h1 | Stock value, expiry, H1 register |
| `/access-log` | admin | access-log | Who opened which patient, reasons first |
| `/print/token/[appointmentId]` | reception | appointments/:id | 80mm: token, doctor, room, tracking link as text |
| `/print/bill/[id]`, `/print/receipt/[id]` | money roles | bills, payments print | A4 and 80mm |
| `/print/lab/[id]` | lab, pathologist, doctor, nurse | lab-orders/:id/print | Values, unit, range, flag in words, verifier |

## 8. Navigation and file ownership

`HOME` in `lib/nav.ts`: owner and admin `/admin`, doctor `/doctor`, nurse `/nurse`, reception `/reception`, billing `/billing`, pharmacist `/pharmacy`, lab `/lab`, pathologist `/lab/verify`. "/" only redirects. A custom role goes to the first nav item it can read.

Phone `DOCK`: doctor `/doctor, /doctor/rounds, /doctor/results, /chart`; nurse `/nurse, /nurse/vitals, /beds, /chart`; reception `/reception, /patients/new, /appointments, /beds`; billing `/billing, /billing/new, /bills, /admissions`; pharmacist `/pharmacy, /pharmacy/sale, /pharmacy/stock, /pharmacy/purchases`; lab `/lab, /lab/orders, /lab/tests`; pathologist `/lab/verify, /lab/orders, /lab/tests`; owner and admin `/admin, /beds, /reports, /patients`.

In section 7, "admin" includes owner. Navigation filters by permission, so the owner sees everything; group it Front desk, Clinical, Pharmacy, Lab, Money, Administration.

- **MOBILE owns:** routes above, `lib/nav.ts` (all roles, from the two tables), `lib/public-paths.ts` (`/t`, `/display`), `lib/status-tones.ts` (all statuses in T), `lib/brand.ts`, `app/theme.css`, `app/fonts.ts`, login look, `components/clinical/*`, actions `queue.ts`, `consult.ts`, `bedside.ts`, `chart.ts`.
- **DESK owns:** routes above, `components/desk/*`, `components/settings/product-settings.tsx`, actions `patients.ts`, `appointments.ts`, `admissions.ts`, `billing.ts`, `pharmacy.ts`, `lab.ts`, `setup.ts`.
- **Shared component, fixed interface:** MOBILE writes `components/clinical/wristband.tsx`: `<Wristband patient={PatientBand} meta?={ReactNode} size?="sm" | "md" />`. DESK imports it and never edits it. It shows allergies only when `allergyStatus` is not null.
- Neither side imports the other's actions. Both may read `lib/types.ts`; nobody edits it. Theme tokens are in PRD.md section 7.
- **SERVER owns** everything in `server/` outside the base.

## 9. Demo data (`src/scripts/demo.ts`)

- Org "Demo Hospital, Sector 00". Every patient surname is "Sample" or "Demo"; phones are +919000000001 onwards; `messageConsent` is false for all, so nothing can be sent. Print footer: "Demo data. Not a real patient."
- The script wipes only the local database, guarded by the base `assertLocalDatabase`. One login per role (owner included), using the base demo login convention. Registration numbers `DEMO-0001`, `DEMO-0002`. `Org.gstin` empty.
- 4 doctors (General Medicine, Paediatrics, Orthopaedics, Gynaecology), Monday to Saturday 09:00-13:00 and 17:00-20:00; one on leave tomorrow.
- 40 patients aged 6 months to 82 years: 5 with allergies, 10 `not_asked`, 2 sharing a phone, 1 likely duplicate pair.
- Today: 18 appointments across all statuses, 6 waiting for one doctor. Past 30 days: about 120 signed consultations with bills, so charts have shape. 6 follow-ups due this week.
- 5 wards (General 8 beds, Semi-private 4, Private 4 at more than ₹5,000, ICU 4, Emergency 2); 9 current admissions, 1 `discharge_ready`, 2 beds cleaning, 1 blocked; 12 past stays. Doses include given, due, overdue and held.
- 12 lab tests with ranges marked "Demo range", 10 orders in every state, 1 critical, 1 revised.
- 40 medicines with invented brand names, 60 batches: 4 expiring, 1 expired, 5 low, 3 Schedule H1. 3 suppliers, 5 purchases, 25 sales, 1 return.
- Payments in all modes, 2 part-paid bills, 1 refund, deposits. Bill and collection totals must reconcile.
- Clinical text stays plain and generic and is not a treatment example.

## 10. Not in v1

Imaging, insurance and TPA claims, ABDM or ABHA, payroll, payment gateway, patient login, patient merge, operation theatre, blood bank, diet, dose or interaction advice, early warning scores, offline entry, Schedule X. Do not add buttons or "coming soon" labels for them, and make no ABDM, NABH or DPDP compliance claim anywhere in the product.
