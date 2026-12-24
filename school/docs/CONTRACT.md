# School and college: v1 build contract

Read with `BRIEF.md` and `docs/PRD.md`. Response shapes are the named interfaces in `web/src/lib/types.ts`; this file does not repeat them.
If the two disagree, `types.ts` wins for field names and this file wins for behaviour.

Contents: 1 Ownership · 2 Conventions · 3 Roles · 4 Row scope · 5 Models · 6 Endpoints · 7 Business rules · 8 Screens · 9 Navigation · 10 Demo data

## 1. Ownership

| Engineer | Owns |
| --- | --- |
| SERVER | Everything product-specific in `server/`: `config/permissions.ts`, `models/`, `controllers/`, `services/`, `routes/product.ts`, `scripts/demo.ts` |
| MOBILE | `web/src/app/theme.css`, `web/src/app/fonts.ts`, `lib/nav.ts`, `lib/public-paths.ts`, login look, routes under `/teacher`, `/student`, `/parent`; `actions/teacher.ts`, `actions/family.ts`; `components/teacher/`, `components/family/` |
| DESK | All other product routes, including every `/print/*` and the public `/enquire/[slug]`; `actions/desk-<feature>.ts`; `components/desk/` |

- Neither web engineer edits the other's files, the kit, the shell or `types.ts`. If both need a helper, each keeps a small one in their own folder.
- MOBILE lists every DESK route in `nav.ts` exactly as in section 9 and adds `/enquire` to `public-paths.ts`.
- DESK uses only the theme variables listed in PRD section 7. They exist under those names.

## 2. Conventions

- All paths below are under `/api`. Response envelope, errors, paging (`?page&limit`, max 100) and money are as in BRIEF.
- "Paged X" means `data: { items: X[], total, page, limit }`. "X[]" means a plain array in `data`. Writes return the updated X unless stated.
- Every model has `org` (indexed) and `timestamps`. Every unique index starts with `org`. "Partial" means `partialFilterExpression`.
- Ids in a body are strings. A referenced id must belong to `req.orgId`; otherwise `404 "Not found."`
- **MongoDB is standalone. No transactions.** Rely on single-document atomic updates with the expected state in the filter, unique indexes, and idempotency keys. Catch duplicate-key errors and return the message listed.
- Every create, update, delete and decision calls `logActivity` with a readable summary. Log money and marks with before and after.
- Shown errors are plain sentences. Unexpected errors: `"Something went wrong. Please try again."`
- User-entered links must start with `https://` or `http://`.
- `year` defaults to the active academic year wherever it is an optional query.

## 3. Resources and default roles

Product resources: `enquiries, students, certificates, staff, academics, timetable, attendance, staff_attendance, leaves, homework, exams, marks, fees, payments, claims, notices, transport, library, reports`. Base: `users, roles, settings, activity`.

R read, C create, U update, D delete.

| Resource | admin | principal | office | accounts | librarian | teacher | student | parent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| enquiries | RCUD | RU | RCUD | - | - | - | - | - |
| students | RCUD | RU | RCU | R | R | R | R | R |
| certificates | RCUD | RC | RC | R | - | - | - | - |
| staff | RCUD | RCU | R | R | R | - | - | - |
| academics | RCUD | RCU | R | R | R | R | - | - |
| timetable | RCUD | RCUD | RCUD | - | - | R | R | R |
| attendance | RCUD | RCU | R | - | - | RCU | R | R |
| staff_attendance | RCUD | RCU | RCU | - | - | - | - | - |
| leaves | RCUD | RCU | RC | RC | RC | RCU | R | RC |
| homework | RCUD | R | - | - | - | RCUD | R | R |
| exams | RCUD | RCUD | R | - | - | R | R | R |
| marks | RCUD | RU | - | - | - | RCU | - | - |
| fees | RCUD | R | - | RCUD | - | - | R | R |
| payments | RCUD | R | - | RCUD | - | - | R | R |
| claims | RCUD | R | - | RU | - | - | RC | RC |
| notices | RCUD | RCUD | RCU | R | R | RC | R | R |
| transport | RCUD | R | RCUD | R | - | - | - | - |
| library | RCUD | R | R | - | RCUD | R | R | R |
| reports | RCUD | R | R | R | - | - | - | - |
| users, roles, settings, activity | RCUD | R | - | - | - | - | - | - |

Role names: Administrator, Principal, Front office, Accounts, Librarian, Teacher, Student, Parent.

`linkedTo`: teacher, principal, office, accounts and librarian link to `Staff`; student to `Student`; parent to `Guardian`.

## 4. Row scope

`services/scope.service.ts` works out the scope from `linkedTo`, not from the role name alone, so custom roles stay safe:

1. `linkedTo` is a Guardian: **FAMILY**, the students that list this guardian.
2. `linkedTo` is a Student: **FAMILY**, that one student.
3. roleKey is `teacher`, or a custom role whose `linkedTo` is teaching Staff: **TEACHER**.
4. roleKey `teacher`, `student` or `parent` with no usable `linkedTo`: sees nothing. `403 "Your login is not linked to a record yet. Ask the office to link it."`
5. Everyone else, including superadmin: **ORG**.

TEACHER terms: *class section* = active sections where they are class teacher. *Taught section* = active sections where they have a TeachingAssignment. *My sections* = both. *Covering* = has a Substitution for that section, date and period.

FAMILY users never see another student, any student's `socialCategory`, `feeCategory` or `penNumber`, or anything unpublished. A row outside the scope returns 404, not 403. If FAMILY omits `student`, use their only or first child.

## 5. Models

Types: S string (trimmed), N number, B boolean, D Date, Day `YYYY-MM-DD`, → ref. `*` required. Enums are the lists of the same name in `types.ts`; repeat them as `as const` lists in the server models.

**Institution** (one per org) — all fields of the `Institution` type. Unique `{org}`; unique partial `{enquirySlug}` where it is a string and greater than "". This one index is global.
Defaults: type `school`, attendanceMode by type (`school` daily, `college` period), attendanceLockTime "23:59", minAttendancePercent 75, workingDays 1-6, lateFee none, libraryLoanDays 14. `skills`: Communication, Teamwork, Creativity, Self-discipline. Periods: 8 lessons plus one break, 08:00 to 14:00. Create on first read if missing.

**AcademicYear** — name*, startDate Day*, endDate Day*, status. Unique `{org,name}`; unique partial `{org}` where status is `active`.

**Programme** — name*, code*, department, order N, active B. Unique `{org,code}`.

**Level** — programme →*, name*, order N*, assessment, isFinal B, repeatAllowed B (true). Unique `{org,programme,name}`. The next level is the next `order` in the same programme; for a school, if there is none and `isFinal` is false, the first level of the next programme by `order`.

**Section** — year →*, level →*, name*, classTeacher → Staff, room, capacity N (40), status. Unique `{org,year,level,name}`. Label: school `"{level} {name}"`; college `"{programme.code} {level} {name}"`.

**Subject** — level →*, name*, code, kind, elective B, credits N (0), order N, active B. Unique `{org,level,name}`. `activity` subjects have no papers.

**TeachingAssignment** — section →*, subject →*, teacher → Staff*. Unique `{org,section,subject}`. Index `{org,teacher}`.

**GradingScale** — name*, passPercent N*, bands `[{grade*, minPercent*, point, label}]` sorted high to low, isDefault. Unique `{org,name}`.

**Guardian** — name*, phone* (10 digits, stored bare), email, occupation, user → User. Unique `{org,phone}`.

**Student** — admissionNo*, name*, dob Day*, gender*, bloodGroup, address, medicalNote, status, admittedOn Day*, leftOn Day, previousSchool, socialCategory, feeCategory, penNumber, apaarId, apaarConsent, dataConsent, dataConsentBy S, dataConsentAt D, guardians `[{guardian →, relation, isPrimary}]` (1 to 4, exactly one primary), documents `[{name, received, receivedOn}]`, transport `{route →, stop ObjectId}` or null, user → User, enquiry → Enquiry, lastFeeReminderOn Day.
Unique `{org,admissionNo}`; unique partial `{org,enquiry}` where enquiry is an ObjectId; indexes `{org,status,name}`, `{org,"guardians.guardian"}`. Default documents: Birth certificate, Previous transfer certificate, Address proof, Photographs. **No Aadhaar field.**

**Enrolment** — student →*, year →*, section →*, rollNo N, status, electives [→ Subject], from Day*, to Day, next `{action, year →, section →}`. Unique partial `{org,student}` where status is `active`; unique partial `{org,section,rollNo}` where status is `active` and rollNo is a number; index `{org,section,status}`.

**Enquiry** — number*, studentName*, guardianName*, phone*, email, dob, gender, level →, source, stage, followUpOn Day, assignedTo → User, address, previousSchool, lostReason, notes `[{text, by S, at}]`. Unique `{org,number}`; indexes `{org,stage,followUpOn}`, `{org,phone}`.

**Staff** — staffNo*, name*, phone*, email, kind, designation, department, joinedOn Day*, leftOn Day, address, qualification, status, leaveAllowed `{casual 12, sick 10, earned 0}`, user → User. Unique `{org,staffNo}`, `{org,phone}`.

**TimetableEntry** — section →*, weekday 1-7*, period N*, subject →*, teacher →*, room S, active B. Three unique partials where active is true: `{org,section,weekday,period}`, `{org,teacher,weekday,period}`, and `{org,room,weekday,period}` also requiring room greater than "".

**Substitution** — date*, section →*, period N*, subject →*, absentTeacher →*, substitute →*. Unique `{org,date,section,period}` and `{org,date,substitute,period}`.

**AttendanceSession** — section →*, date*, period N* (0 daily), subject →, marks `[{student →, status, note}]`, version N, clientKey S, takenBy → User, takenAt D, alerted [→ Student]. One document per sheet, so a save is atomic. Unique `{org,section,date,period}`; index `{org,"marks.student",date}`.

**AttendanceCorrection** — session →*, student →*, date*, period, from*, to*, reason*, status, requestedBy → User, decidedBy → User. Unique partial `{org,session,student}` where status is `pending`.

**StaffAttendance** — date*, version N, rows `[{staff →, status, inTime, note}]`. Unique `{org,date}`.

**Leave** — kind `student|staff`*, student →, staff →, type (staff), from*, to*, days N, reason*, status, requestedBy → User, decidedBy → User, decisionNote. Indexes `{org,kind,status}`, `{org,student,from}`, `{org,staff,from}`.

**Homework** — section →*, subject →*, teacher →*, title*, details, link, assignedOn*, dueOn*, clientKey. Unique `{org,clientKey}`; index `{org,section,dueOn}`.
**HomeworkStatus** — homework →*, student →*, status, remark. Unique `{org,homework,student}`. A missing row means `pending`.

**Exam** — year →*, name*, kind, startDate*, endDate*, status, sections [→]*, scale →*, passSeparately B, components `[{exam →, weight}]`, ownWeight N (100), publishedAt D. Unique `{org,year,name}`.
**ExamPaper** — exam →*, section →*, subject →*, date, startTime, endTime, room, maxTheory N*, maxInternal N, status. Unique `{org,exam,section,subject}`.
**Mark** — paper →*, student →*, state, theory N, internal N, enteredBy → User. Unique `{org,paper,student}`.
**ReportCard** — exam →*, student →*, section →*, remark, skills `[{name, level}]`, plus the computed snapshot fields of the `ReportCard` type. Unique `{org,exam,student}`. The class teacher writes `remark` and `skills` before publishing; publishing fills the rest.

**FeeHead** — name*, rteExempt B, active. Unique `{org,name}`.
**FeeStructure** — year →*, name*, levels [→]*, installments `[{_id, name*, dueDate*, transportMonths N, lines [{head →, amountPaise}]}]`, billed B. Unique `{org,year,name}`.
**Concession** — student →*, year →*, head → or null, kind, percent N, amountPaise N, reason*, active, createdBy.
**Invoice** — number*, student →*, year →*, section →*, structure → or null, installmentKey S*, title*, dueDate*, lines `[{head →, name, amountPaise, concessionPaise}]`, grossPaise, concessionPaise, netPaise, paidPaise 0, lateFeePaidPaise 0, lateFeeWaivedPaise 0, receiptIds [→], state `open|cancelled`. Unique `{org,number}`; unique partial `{org,student,installmentKey}` where state is `open`; index `{org,state,dueDate}`. `installmentKey` is the installment `_id`, or `manual:<idempotencyKey>`.
**Receipt** — number, idempotencyKey*, student →*, amountPaise*, mode*, reference, paidOn*, allocations `[{invoice →, principalPaise, lateFeePaise}]`, status, balanceAfterPaise, collectedBy → User, cancelReason, cancelledBy. Unique `{org,idempotencyKey}`; unique partial `{org,number}` where number is a string; indexes `{org,status,paidOn}`, `{org,student}`.
**PaymentClaim** — student →*, amountPaise*, utr*, paidOn*, status, live B, submittedBy → User, rejectReason, receipt →. Unique partial `{org,utr}` where live is true. `live` turns false on rejection.

**Notice** — title*, body*, audience, sections [→], needsAck, pinned, createdBy → User, clientKey. Unique `{org,clientKey}`. **NoticeRead** — notice →*, user →*, readAt, acknowledgedAt. Unique `{org,notice,user}`.
**CalendarEvent** — title*, kind, from*, to*, details. Index `{org,from}`.
**TransportRoute** — name*, vehicleNo, driverName, driverPhone, attendantName, attendantPhone, capacity N, stops `[{_id, name, pickupTime, dropTime, monthlyFeePaise}]`, active. Unique `{org,name}`.
**Book** — title*, author, isbn, category, shelf, copies N, available N, active. Index `{org,title}`.
**BookIssue** — book →*, borrowerKind, student →, staff →, borrowerId ObjectId*, issuedOn, dueOn, returnedOn, status, finePaise, finePaid. Unique partial `{org,book,borrowerId}` where status is `issued`.
**Certificate** — number*, kind, student →*, issuedOn, purpose, snapshot, issuedBy → User. Unique `{org,number}`; unique partial `{org,student}` where kind is `transfer`.

Counters: `admission` → `ADM-00001`, `staff` → `STF-0001`, `enquiry` → `ENQ-00001`, `invoice` → `INV/2026-27/00001`, `receipt` → `RCP/2026-27/00001`, `cert-<kind>` → `BON|CHR|TC/2026-27/0001`. Invoice, receipt and certificate counters restart per academic year name.

## 6. Endpoints

`res:action` is the `authorize` check. "Signed in" means `verifyToken` only. Scope: O = ORG only; T, F = teacher and family with the limit shown.

### Institution and academics
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /institution | Signed in | → Institution | All |
| PATCH /institution | settings:update | any Institution field but `_id` → Institution | Changing `type` when students exist: 409 "Institution type cannot change after students are added." Slug taken: 409 "This enquiry link is already in use." |
| GET /academics/setup | academics:read | `?year` → AcademicSetup | O and T (all sections, for filters only) |
| POST /academics/years; PATCH /academics/years/:id | academics:create / update | name, startDate, endDate → AcademicYear | O. End before start: 400 |
| POST /academics/years/:id/activate | academics:update | → AcademicYear | O. See 7.1 |
| POST /academics/years/:id/copy-sections | academics:create | `{fromYear}` → `{created}` | O. Copies sections without class teachers. Safe to repeat |
| POST, PATCH /:id, DELETE /:id on `/academics/programmes`, `/levels`, `/sections`, `/subjects`, `/scales` | academics:create / update / delete | model fields → the row type | O. In use: 409 "This is in use and cannot be deleted." |
| GET /academics/assignments | academics:read | `?section&teacher` → TeachingAssignment[] | T: own |
| PUT /academics/assignments | academics:update | `{section, subject, teacher or null}` → `{ok:true}` | O. Upsert; null removes. Timetable entries for that section and subject keep their teacher until edited |

`/academics/levels`, `/sections`, `/subjects` and `/scales` are full paths under `/academics`.

### Enquiries and students
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /public/enquiry/:slug | Public | → PublicEnquiryForm | Closed or unknown: 404 "This enquiry form is not open." |
| POST /public/enquiry/:slug | Public | studentName, guardianName, phone, email?, level, previousSchool?, message?, consent:true, website (honeypot) → `{number}` | Rate limit by IP with the base limiter. At most 3 a day per phone: 429 "You have already sent an enquiry today. The office will call you." Filled honeypot: return a fake success |
| GET /enquiries | enquiries:read | `?q&stage&source&due=today` → Paged EnquiryRow | O |
| POST /enquiries | enquiries:create | detail fields → EnquiryDetail | O |
| GET, PATCH, DELETE /enquiries/:id | enquiries:read / update / delete | fields, stage, followUpOn, assignedTo, lostReason → EnquiryDetail | O. `enrolled` cannot be set here. `lost` needs lostReason |
| POST /enquiries/:id/notes | enquiries:update | `{text}` → EnquiryDetail | O |
| POST /students | students:create | StudentInput (below) → StudentDetail | O. See 7.2 |
| GET /students | students:read | `?q&section&level&status&route&limit` → Paged StudentRow | T: my sections. F: own. Default status `active`. Also used by Picker |
| GET, PATCH /students/:id | students:read / update | own fields except guardians and enrolment → StudentDetail | T: my sections. F: own |
| PUT /students/:id/guardians | students:update | `[{guardian?, name, phone, email, occupation, relation, isPrimary}]` → StudentDetail | O. Match by phone, reuse the guardian |
| PATCH /students/:id/enrolment | students:update | `{section?, rollNo?, electives?}` → StudentDetail | O. Same level and year only: 400 "Use promotion to change the class." Roll number taken: 409 "Roll number 12 is already used in this section." |
| PUT /students/:id/transport | transport:update | `{route, stop}` or null → StudentDetail | O. Full bus is a warning in the UI, not a block |
| PUT /students/:id/consent | students:read | `{dataConsent?, apaarConsent?}` (`given` or `refused`) → StudentDetail | F by Guardian only. ORG users need students:update and must send `by` (guardian name) |
| POST /students/:id/login; POST /guardians/:id/login; POST /staff/:id/login | users:create, or students:create for the first two | `{reset?:true}`; staff also `{roleKey}` → LoginCreated | O. No phone or email: 400 "Add a phone number first." Phone already used by another login: 409 "This phone number already has a login." Student login uses their email, or `admissionNo` in lower case plus `@` plus the org's enquiry slug and `.local` when there is none |

`StudentInput`: enquiry?, name*, dob*, gender*, admittedOn, address, medicalNote, bloodGroup, previousSchool, socialCategory, feeCategory, penNumber, guardians*, section*, rollNo?, electives?, dataConsent.

Office may never create a staff login: `/staff/:id/login` needs `users:create`. `roleKey` must not be student or parent.

### Staff, staff attendance, leave
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /staff | staff:read | `?q&kind&status` → Paged StaffRow | O |
| POST /staff; GET, PATCH /staff/:id | staff:create / read / update | model fields → StaffDetail | O. Phone used: 409 "Another staff member has this phone number." |
| POST /staff/:id/leave-service | staff:update | `{leftOn}` → StaffDetail | O. With active lessons or class sections: 409 "Move their lessons and class sections first." Then set `left` and disable the login |
| GET /me/staff | Signed in | → StaffDetail | Own record |
| GET /staff-attendance | staff_attendance:read | `?date` → StaffDay | O |
| PUT /staff-attendance | staff_attendance:update | `{date, version, rows:[{staff,status,inTime,note}]}` → StaffDay | O. Same version rule as 7.4. Future date: 400 |
| GET /leaves/staff | leaves:read | `?status&mine=1&from&to` → Paged StaffLeave | Users without staff_attendance:read see only their own |
| POST /leaves/staff | leaves:create | `{type, from, to, reason}`; O with staff_attendance:update may add `staff` → StaffLeave | Overlap: 409 "There is already a leave request for these days." |
| POST /leaves/staff/:id/decide | staff_attendance:update | `{status: approved or rejected, note}` → StaffLeave | O. Nobody decides their own: 403 "Someone else has to approve your leave." Admin may |
| GET /leaves/student | leaves:read | `?status&student` → Paged StudentLeave | T: class sections. F: own |
| POST /leaves/student | leaves:create | `{student, from, to, reason}` → StudentLeave | F by Guardian. Up to 30 days, from at most 7 days ago |
| POST /leaves/student/:id/decide | leaves:update | as above → StudentLeave | T: class sections. O |
| POST /leaves/:id/cancel | leaves:create | → `{ok:true}` | Requester, only while pending or before `from` |

### Timetable
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /timetable | timetable:read | `?section` or `?teacher` or `?student` → Timetable | T: own or my sections. F: own section |
| PUT /timetable/entry | timetable:update | `{section, weekday, period, subject, teacher, room}` → TimetableEntry | O. Clash messages in 7.5 |
| DELETE /timetable/entry/:id | timetable:delete | → `{ok:true}` | O |
| GET /timetable/day | timetable:read | `?date&teacher or section or student` → DayLesson[] | As above |
| GET /substitutions | timetable:update | `?date` → CoverNeed[] | O |
| PUT /substitutions | timetable:update | `{date, section, period, substitute or null}` → CoverNeed | O. Busy: 409 "{teacher} already has a class in this period." Notify the substitute |

### Student attendance
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /attendance/sheet | attendance:read | `?section&date&period` → AttendanceSheet | T: rule 7.4. Not F |
| PUT /attendance/sheet | attendance:update | `{section, date, period, subject?, version, clientKey, exceptions:[{student,status,note?}]}` → AttendanceSaved | 7.4 |
| GET /attendance/day | attendance:read | `?date` → SectionDayAttendance[] | T: my sections. Not F |
| GET /attendance/student/:id | attendance:read | `?from&to` (default: year to date) → StudentAttendance | T: my sections. F: own |
| GET /attendance/corrections | attendance:read | `?status` → Paged AttendanceCorrection | T: own requests. Not F |
| POST /attendance/corrections | attendance:update | `{section, date, period, student, to, reason}` → AttendanceCorrection | T. Sheet not locked: 400 "You can still edit this sheet." |
| POST /attendance/corrections/:id/decide | attendance:update | `{status}` → AttendanceCorrection | O only |

### Homework
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /homework | homework:read | `?student&section&subject&due=open or past` → Paged HomeworkItem | T: own. F: own section and electives, with `mine` |
| POST /homework | homework:create | `{sections:[], subject, title, details, link, dueOn, clientKey}` → HomeworkItem[] | T: taught section and subject. Stored key is `clientKey:sectionId`. Notify families |
| GET, PATCH, DELETE /homework/:id | homework:read / update / delete | → HomeworkDetail | T: own. F gets HomeworkItem only |
| PUT /homework/:id/statuses | homework:update | `{rows:[{student,status,remark?}]}` → HomeworkDetail | T: own |
| PUT /homework/:id/mine | homework:read | `{student, done: boolean}` → HomeworkItem | F. Not after `checked`: 409 "Your teacher has already checked this." |

### Exams and results
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /exams | exams:read | `?year&status` → ExamRow[] | T: exams with my sections. F: published, and marks_open only for the date sheet |
| POST /exams | exams:create | name, kind, startDate, endDate, sections, scale, passSeparately, components, ownWeight, defaultMaxTheory, defaultMaxInternal → ExamDetail | O. Creates papers. Weights not 100: 400 "Weights must add up to 100." |
| GET, PATCH, DELETE /exams/:id | exams:read / update / delete | → ExamDetail | O. Delete only in draft. Sections and weights fixed after draft. T: read, only papers of my sections |
| POST /exams/:id/papers | exams:update | → ExamDetail | Adds missing papers after a subject was added. Safe to repeat |
| PATCH /exams/:id/papers/:paperId | exams:update | date, times, room, maxTheory, maxInternal, `status:"open"` to reopen → ExamPaper | O. Max below an entered mark: 409 |
| POST /exams/:id/status | exams:update | `{status}` → ExamDetail | O. 7.7 |
| GET /marks/papers | marks:read | `?exam&status` → ExamPaper[] | T: assigned subject and section |
| GET /marks/papers/:id | marks:read | → MarkSheet | Same |
| PUT /marks/papers/:id | marks:update | `{rows:[{student,state,theory,internal}], submit?:true}` → MarkSheet | Same. 7.7 |
| GET, PUT /marks/remarks | marks:read / update | `?exam&section`; body `{exam, section, rows:[{student,remark,skills}]}` → RemarkSheet | T: class section only |
| GET /papers/upcoming | exams:read | `?student` → ExamPaper[] | F: own |
| GET /report-cards | exams:read | `?exam&section&student` → Paged ReportCardRow | T: my sections. F: own. Published only |
| GET /report-cards/:id | exams:read | → ReportCard | Same |
| GET /report-cards/print | exams:read | `?exam&section` → ReportCard[] | O, T class section |

Register `/report-cards/print` before `/report-cards/:id`.

### Fees
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /fees/setup | fees:read | `?year` → `{heads: FeeHead[], structures: FeeStructure[]}` | O |
| POST, PATCH /:id, DELETE /:id on /fees/heads and /fees/structures | fees:create / update / delete | → row type | O. Billed structure: 409 "Invoices already exist for this structure, so its amounts cannot change." |
| POST /fees/structures/:id/generate | fees:create | `{installment}` → GenerateResult | O. 7.8. Safe to repeat |
| GET, POST /fees/concessions; PATCH /:id | fees:read / create / update | `?student`; → Concession[] / Concession | O. Applies to invoices made later |
| GET /fees/invoices | fees:read | `?q&section&status&student` → Paged Invoice | F: own |
| POST /fees/invoices | fees:create | `{student, title, dueDate, lines:[{head,amountPaise}], idempotencyKey}` → Invoice | O. One-off bill |
| POST /fees/invoices/:id/cancel | fees:delete | `{reason}` → Invoice | O. Something paid: 409 "Cancel its receipts first." |
| POST /fees/invoices/:id/waive | payments:update | `{amountPaise, reason}` → Invoice | O. Late fee only, up to the late fee due |
| GET /fees/account/:student | fees:read | `?asOf` → FeeAccount | F: own |
| GET /fees/dues | payments:read | `?q&section&overdue=1` → Paged DueRow | O. Highest balance first |
| POST /fees/reminders | payments:create | `{students:[]}` (max 200) → ReminderResult | O. 7.8 |
| POST /receipts | payments:create | `{student, amountPaise, mode, reference, paidOn, invoices?:[], idempotencyKey}` → Receipt | O. 7.9 |
| GET /receipts; GET /receipts/:id | payments:read | `?q&mode&from&to&status` → Paged ReceiptRow; Receipt | F: own, posted and cancelled |
| POST /receipts/:id/cancel | payments:delete | `{reason}` → Receipt | O. 7.9 |
| GET /claims | claims:read | `?status` → Paged PaymentClaim | F: own |
| POST /claims | claims:create | `{student, amountPaise, utr, paidOn}` → PaymentClaim | F, O. UTR used: 409 "This UTR has already been submitted." Notify users with claims:update |
| POST /claims/:id/decide | claims:update **and** payments:create | `{status: confirmed or rejected, reason?}` → PaymentClaim | O. 7.9 |

### Notices, calendar, transport, library, certificates
| Method, path | Access | Query / body → response | Scope and errors |
| --- | --- | --- | --- |
| GET /notices | notices:read | → Paged Notice, pinned first | 7.10 |
| POST /notices | notices:create | title, body, audience, sections, needsAck, pinned, clientKey → Notice | T: audience `sections`, my sections, not pinned |
| PATCH, DELETE /notices/:id | notices:update / delete | → Notice | O |
| POST /notices/:id/read | notices:read | `{acknowledge?:true}` → `{ok:true}` | Audience members |
| GET /calendar | Signed in | `?from&to` → CalendarEvent[] | All |
| POST, PATCH /:id, DELETE /:id on /calendar | notices:create / update / delete | → CalendarEvent | O |
| GET /transport/routes; GET /transport/routes/:id | transport:read | → TransportRoute[]; TransportRouteDetail | O. Families see their stop in StudentDetail |
| POST, PATCH /:id, DELETE /:id on /transport/routes | transport:create / update / delete | → TransportRoute | O. Removing a stop with riders: 409 "Move its students to another stop first." |
| GET /library/books | library:read | `?q&category&available=1` → Paged Book | All |
| POST, PATCH /:id, DELETE /:id on /library/books | library:create / update / delete | → Book | O. Copies below issued: 409 |
| GET /library/issues | library:read | `?status&overdue=1&borrower` → Paged BookIssue | F: own. T: own |
| POST /library/issues | library:create | `{book, borrowerKind, borrower, dueOn?}` → BookIssue | None left: 409 "No copy is available." Already has it: 409 |
| POST /library/issues/:id/return | library:update | `{status: returned or lost, finePaid}` → BookIssue | 7.11 |
| GET, POST /certificates; GET /certificates/:id | certificates:read / create | `?q&kind`; `{student, kind, purpose, leftOn?, conduct?, reasonForLeaving?, overrideDues?}` → Paged Certificate / Certificate | O. 7.11 |

### Promotion, homes, reports
| Method, path | Access | Query / body → response | Scope |
| --- | --- | --- | --- |
| GET /promotion | academics:update | `?section` → PromotionPreview | O |
| POST /promotion | academics:update | `{fromSection, on, rows:[{student, action, toSection?}]}` → PromotionResult | O. 7.6 |
| GET /home/teacher | attendance:read | → TeacherHome | T only |
| GET /home/student | students:read | → LearnerHome | Student login |
| GET /home/parent | students:read | `?student` → ParentHome | Guardian login |
| GET /home/principal | reports:read and attendance:read | → PrincipalHome | O |
| GET /home/office | enquiries:read | → OfficeHome | O |
| GET /home/accounts | payments:read | → AccountsHome | O |
| GET /home/library | library:update | → LibraryHome | O |
| GET /reports/attendance, /reports/admissions | reports:read plus attendance:read or enquiries:read | `?from&to` → AttendanceReport, AdmissionsReport | O |
| GET /reports/collection, /reports/dues | reports:read plus payments:read | `?from&to`; none → CollectionReport, DuesReport | O |
| GET /reports/results | reports:read plus exams:read | `?exam` → ResultsReport | O |
| GET /reports/records | reports:read plus students:update | → RecordsReport | O |

## 7. Business rules

### 7.1 Academic year and terms
One year is active. Activating a year closes the active one first (filter `status: active`), then activates the target. If the second step fails, repeating the call completes it.
A school section lives for the year. A college section is one semester run: Semester 1 and Semester 2 sections can both belong to 2026-27. Closing a section sets its timetable entries `active: false`, which frees teachers and rooms.

### 7.2 Admission
1. Upsert guardians by `{org, phone}`. An existing guardian means siblings are linked automatically. Never overwrite an existing guardian's name silently; keep the stored one.
2. Take the next admission number and insert the Student with `enquiry`. A duplicate on `{org,enquiry}` means a repeat: load that student and continue.
3. Insert the active Enrolment if missing. `rollNo` defaults to the highest in the section plus 1; on a duplicate, retry up to 5 times.
4. Set the enquiry to `enrolled`.
Every step can be repeated. A section over capacity is allowed; the form warns.

### 7.3 Consent
Consent is per purpose and refusal is an equal choice. A refusal never blocks admission, attendance or results. `apaarId` can be saved only when `apaarConsent` is `given`; a later refusal clears it and logs that. Messages to a family use only the guardian's contact.

### 7.4 Attendance
- `period` is 0 in daily mode. In period mode it must be a lesson in that section's timetable on that weekday, and `subject` comes from it.
- **Who can mark.** Daily: the class teacher, the teacher taking the section's first lesson that day, or ORG with attendance:update. Period: that lesson's teacher, the substitute, or ORG.
- **Save.** The client sends exceptions only. The server fills in every other active student as present, so a sheet is always complete. Elective subjects list only students who chose them.
- **Version.** First save sends `version: null` and inserts. Later saves use `updateOne({_id, version})` and increment. A mismatch or duplicate: if the stored `clientKey` equals the sent one, return success; otherwise 409 "Someone else updated this sheet. Open it again to see the latest."
- **Lock.** After `attendanceLockTime` on that date a TEACHER cannot save: 403 "This sheet is locked. Send a correction request." ORG can still save. No future dates. Teachers cannot go before today.
- **Holiday or weekly off.** `closedReason` is set and saving returns 400 with it.
- **Leave.** Approved student leave pre-fills `leave`. The teacher may change it to present.
- **Alert.** For each student now absent, claim with `updateOne({_id, alerted: {$ne: student}}, {$push: {alerted: student}})`. Only a successful claim notifies the guardian and records a message. If an alerted student is changed to present or late, send one correction and pull them from `alerted`.
- **Percent** = (present + late) / marked days × 100, two decimals, null when nothing is marked. Leave counts as not attended and is shown separately.
- **Correction.** Approve: change `pending` to `approved` in the filter, then set the mark and increment the version. Repeating an approve re-applies the mark and returns success.

### 7.5 Timetable
One section cell holds one lesson, so electives that run side by side need separate sections or separate periods in v1.
Break periods cannot hold lessons. The teacher must be assigned to the subject and section; if there is no assignment, create it; if another teacher holds it, 409 "{subject} in {section} is assigned to {teacher}."
Unique-index clashes, by index: "{teacher} already teaches {section} in this period on {day}." · "{room} is already used by {section} in this period on {day}." The same section cell is an update, not a clash.
**Cover needed** = active lessons on that weekday whose teacher has approved leave, or is marked absent or on leave that day. Suggestions exclude teachers who are away, teaching or already covering in that period. A substitution on a changed day is deleted when the leave is cancelled.

### 7.6 Promotion
Per student, in order:
1. `updateOne({student, section: fromSection, status: "active"}, {status, to: on, next: {action, year, section}})` with status `promoted`, `repeated` or `completed`.
2. For promote and repeat, insert the new active Enrolment from `next`. Roll numbers follow name order unless kept.
3. For complete (final level only), set the student to `alumni`.
If step 1 matches nothing but an enrolment with `next` exists and there is no active one, do step 2 only and count it as `alreadyMoved`. When no active students remain, close the section. A target can be in the same year (semesters) or the next. `repeat` on a level with `repeatAllowed: false`: 400 "Students cannot be held back in this class."

### 7.7 Exams and grading
- Creating an exam creates one paper per section and non-activity subject. Sections whose level uses `descriptors` get no papers, only remarks and skills.
- Status: `draft` → `marks_open` → `published`. Back from published to marks_open needs exams:update, hides results from families at once and is logged.
- Marks: 0 ≤ theory ≤ maxTheory and 0 ≤ internal ≤ maxInternal, in steps of 0.5. `absent` and `exempt` clear the numbers. Error names the student: "Marks for {name} are above the maximum of 80."
- A teacher saves any time while the paper is `open` and the exam is `marks_open`. `submit` needs every student entered: 409 "3 students have no marks yet." Submitted papers are read-only until reopened.
- Publish needs every paper submitted: 409 "Marks are still open for: Maths 8 B, Science 8 B." Compute and upsert every ReportCard, then set `published` last. Repeating it is safe.
- **Subject percent** = (theory + internal) / (maxTheory + maxInternal) × 100. Absent = 0, shown as AB. Exempt = left out of all totals, shown as EX.
- **With components:** subject percent = Σ(component percent × weight) + own percent × ownWeight, all over 100. A component where the student was exempt is dropped and the remaining weights are scaled up. Component exams must be published.
- **Grade** = the first band, high to low, with percent ≥ minPercent. **Pass** = percent ≥ scale.passPercent; with `passSeparately`, theory and internal must each reach it.
- Card total: school = sum of marks, and percent = the mean of subject percents. Result `pass` when every subject passes. Descriptor levels: `not_applicable`.
- College: SGPA = Σ(credits × point) / Σ credits, failed subjects have point 0. CGPA is the same over all published `semester_end` cards up to this one. Two decimals. Null for schools.
- Round only for display and storage at two decimals, never between steps.

### 7.8 Invoices
- `generate` bills every student with an active enrolment in a section of the structure's year and levels, for one installment. Copy the lines, drop `rteExempt` heads for `rte` students, add "Transport" = stop's monthly fee × transportMonths for riders (never part of a concession).
- Concessions per line: percent first on the line amount (`Math.round`), then fixed amounts, never below 0. A fixed amount without a head goes to lines from the largest down.
- net = gross − concession. Net 0 is skipped. The unique index makes a second run count as `alreadyBilled`. Set `billed: true` before the first insert.
- To change an unpaid invoice, cancel it, change the concession, generate again.
- **Late fee is worked out when read**, as of a date (today, or the payment date). It applies when principal is still owed and date > dueDate + graceDays. `flat` = amount once. `per_day` = amount × days after dueDate + graceDays. Apply the cap if above 0. Due = max(0, accrued − waived − already paid). It is 0 once the principal is cleared.
- Status: cancelled; paid when paidPaise ≥ netPaise; overdue when dueDate < today; partial when paidPaise > 0; else due. Filters use the same conditions.
- Reminder: claim with `updateOne({_id, lastFeeReminderOn: {$ne: today}}, {lastFeeReminderOn: today})`, then notify and `sendMessage` to the primary guardian. One a day per student.

### 7.9 Receipts
1. Amount is a whole number of paise above 0 and at most the balance as of `paidOn`: 400 "The amount is more than the ₹4,500.00 due." No advances in v1. `paidOn` is not in the future and at most 30 days back. `reference` is required except for cash. For UPI, a reference already on a posted receipt: 409.
2. If `idempotencyKey` exists: same student and amount returns that receipt, resuming it if `processing`; otherwise 409.
3. Allocate oldest due date first. On each invoice the late fee is settled first, then the principal. Insert the receipt as `processing` with its allocations.
4. For each allocation: `updateOne({_id, state: "open", paidPaise: seen, lateFeePaidPaise: seen, receiptIds: {$ne: id}}, {$inc, $push})`. If it does not match and `receiptIds` already has the id, continue. Otherwise undo applied ones (filter `receiptIds: id`, `$inc` back, `$pull`), set `failed`, and return 409 "This account changed while you were saving. Check the balance and try again." The web uses a new key for the next try.
5. Take the receipt number, store balanceAfterPaise, set `posted`, notify the guardian.
- A `processing` receipt older than 2 minutes on the same student is resumed before a new one starts.
- **Cancel:** change `posted` to `cancelled` in the filter, then undo each allocation. Repeating it finishes the undo. The number stays used. A bounced cheque is a cancellation with that reason.
- Money reports count `posted` receipts by `paidOn`. Σ principal + Σ late fee must equal Σ amount, and Σ by mode must equal the total.
- **Claim confirm:** `submitted` → `confirming`, create the receipt with key `claim:<id>`, mode `upi`, reference UTR, then `confirmed`. Allowed again while `confirming`. If the receipt fails with a user error, go back to `submitted` and show it.
- The app never says a payment is received from the UPI link alone. Until confirmed it reads "Waiting for the accounts office to confirm."

### 7.10 Notices
Everyone sees `everyone`; staff logins see `staff`; family logins see `families`; `sections` reaches families of active students there plus its teachers. Creating one sends an in-app notification to each recipient. `reach` counts user logins.

### 7.11 Library and certificates
Issue: `updateOne({_id: book, available: {$gt: 0}}, {$inc: {available: -1}})`, then insert the issue; if the insert fails, add the copy back. Return: change `issued` in the filter first, then add the copy back. `lost` lowers `copies` instead. Fine = days after dueOn × fine per day, fixed on return, recorded here and not in fee accounts.
Transfer certificate: balance must be 0, or 409 "₹4,500.00 is due. Clear it or record a reason to override." `overrideDues` is a reason text and needs certificates:delete. Issuing it sets the student and enrolment to `left` and disables the student login. A second one returns the first. Bonafide and character certificates change nothing.

### 7.12 Alerts go to
`notify` always; `sendMessage` (WhatsApp) only for absence, fee reminder, receipt, result published. If no key is configured the message is only logged.

## 8. Screens

Every screen: useful empty state, errors in plain words, holds at 360, 768 and 1366px, light and dark.

### MOBILE engineer
| Route | Role | Data | Contains |
| --- | --- | --- | --- |
| /login (look only) | All | base | Exercise-book cover: institution label, ruled lines, margin line. No invented numbers |
| /teacher | teacher | /home/teacher | The day as a ruled page: periods down the margin line, current one highlighted. Attendance card first, with "Take attendance". Then covers, leave requests, homework to check, marks due, notices. LiveRefresh |
| /teacher/attendance | teacher | /attendance/day, /home/teacher | Section and lesson chips; opens the sheet. Skips itself when there is one task |
| /teacher/attendance/sheet?section&date&period | teacher | /attendance/sheet | One row per student, 52px. Tap cycles present → absent → late → present; long press or the row menu for leave and a note. Boys/girls not separated. Sticky bar: "38 present, 2 absent" + Save. Unsaved changes kept in localStorage by section, date and period, with the same clientKey for retries. Locked: request correction |
| /teacher/homework | teacher | /homework, taught list from /home/teacher | Open and past tabs, FormDialog: sections as chips, subject preselected, due tomorrow preselected |
| /teacher/homework/[id] | teacher | /homework/:id | Student list: tap to mark checked or incomplete, "Mark rest checked" |
| /teacher/marks | teacher | /marks/papers | Papers by exam with entered/total |
| /teacher/marks/[paperId] | teacher | /marks/papers/:id | Numeric keypad inputs, Next moves down, AB and EX buttons, autosave after 1s and on blur, saved state shown, Submit |
| /teacher/remarks?exam&section | class teacher | /marks/remarks | One student at a time: skills as segmented choice, remark, next |
| /teacher/timetable | teacher | /timetable?teacher | Day tabs on phones, week grid from 768px |
| /teacher/class, /teacher/class/[studentId] | teacher | /students?section, /students/:id, /attendance/student/:id, /report-cards | Section chips, search, call button, medical note, attendance, results. No fees |
| /teacher/leaves | teacher | /leaves/staff?mine, /leaves/student, /me/staff | Tabs: Students' requests, My leave. Balances, apply form |
| /teacher/notices | teacher | /notices | Read, acknowledge, send to my sections |
| /student | student | /home/student | Next class, homework due, attendance ring against the minimum, next paper, latest result |
| /student/timetable, /homework, /attendance, /results, /fees, /library, /notices | student | /timetable, /homework, /attendance/student, /report-cards + /papers/upcoming, /fees/account, /library/issues, /notices | One job each. Mark homework done in place. Month calendar for attendance |
| /parent | parent | /home/parent | Child switcher at top (kept in `?student`), today's status in one sentence, homework, fees due with Pay, results, notices |
| /parent/attendance | parent | /attendance/student, /leaves/student | Calendar, percent against the minimum, "Apply for leave" |
| /parent/homework, /results, /timetable, /notices | parent | as student | Same components as the student ones, with the child switcher |
| /parent/fees | parent | /fees/account, /claims | Balance, invoices with lines, receipts. Pay: `upi://pay?pa=&pn=&am=&cu=INR&tn=` link, copy UPI ID, then "I have paid" with UTR |
| /parent/child | parent | /students/:id, /library/issues | Record, bus stop and times, library books, consent choices with "Allow" and "Do not allow" as equal buttons |

Links to `/print/report-card/[id]` and `/print/receipt/[id]` are allowed from these screens.

### DESK engineer
| Route | Roles | Data | Contains |
| --- | --- | --- | --- |
| /principal | admin, principal | /home/principal | Morning register: present today, sections not marked (names, call teacher), staff away and open covers, approvals, money, admissions, two trends |
| /office | office | /home/office | Follow-ups to call today, funnel, sections not marked, staff attendance, covers, incomplete records, recent admissions |
| /accounts | accounts | /home/accounts | Collect button and student Picker on top, today by mode, claims to confirm, biggest dues, recent receipts |
| /library | librarian, office, admin, principal | /home/library, /library/books, /library/issues | Tabs: Desk (issue, return, overdue), Books |
| /enquiries, /enquiries/[id] | admin, principal, office | /enquiries | Stage tabs with counts, follow-up filter. Detail: notes, next follow-up, call, WhatsApp link, "Enrol" |
| /students, /students/new, /students/[id] | admin, principal, office, accounts, librarian | /students, /academics/setup | List with section and status filters. New is one page in three parts and accepts `?enquiry=`. Detail tabs: Record, Family and logins, Attendance, Results, Fees (if allowed), Documents and consent |
| /staff, /staff/[id] | admin, principal, office, accounts | /staff | List; detail with assignments, balances, login, end service |
| /staff-attendance | admin, principal, office | /staff-attendance | Everyone present button, tap exceptions, in-time |
| /approvals | admin, principal | /leaves/staff, /attendance/corrections | Two tabs, approve or reject in place, lessons to cover shown |
| /attendance, /attendance/[sectionId] | admin, principal, office | /attendance/day, /attendance/sheet | Section list for a date; sheet, editable with attendance:update |
| /timetable | admin, principal, office | /timetable, /academics/assignments | By section or teacher. Desktop grid, tap a cell to set subject, teacher, room. Day list on phones |
| /substitutions | admin, principal, office | /substitutions | Date, each open lesson with top suggestion as a one-tap button |
| /exams, /exams/[id] | admin, principal, office (read) | /exams | Create form; detail: date sheet, progress by paper, reopen, publish, result list, print by section |
| /fees/structures | admin, accounts, principal (read) | /fees/setup | Heads, structures with installments, "Split yearly amount" helper, generate with count shown first |
| /fees/invoices | same | /fees/invoices | Filters, cancel, waive, one-off bill |
| /fees/collect?student | admin, accounts | /fees/account | Picker, balance, amount prefilled with balance, mode, reference, "Collect ₹4,500". Then print or next student. New idempotencyKey per form; disabled while saving |
| /fees/dues | admin, accounts, principal | /fees/dues | Select rows, send reminders |
| /fees/receipts | same | /receipts | Filters, print, cancel with reason |
| /fees/claims | admin, accounts, principal (read) | /claims | UTR large and copyable, confirm or reject |
| /notices | all but teacher, student, parent | /notices | List, create, reach |
| /calendar | admin, principal, office | /calendar | Month and list, add holiday or event |
| /transport, /transport/[id] | admin, principal, office, accounts | /transport/routes | Routes, stops, riders list to print |
| /certificates | admin, principal, office, accounts | /certificates | Issue and reprint |
| /reports?tab | by permission | /reports/* | Attendance, Collection, Dues, Results, Admissions, Records. Totals, chart, table, "Download CSV" made in the browser from the rows |
| /my-leave | principal, office, accounts, librarian | /leaves/staff?mine, /me/staff | Apply and track |
| /setup/institution | admin, principal (read) | /institution | Identity, type, bell times, attendance rules, late fee, UPI, library, enquiry link |
| /setup/academics | admin, principal | /academics/setup, /assignments | Tabs: Years, Programmes and classes, Sections, Subjects, Teachers, Grading. Labels from `TERMS` |
| /setup/promotion?section | admin, principal | /promotion | Preview with result and attendance, action per student, target section |
| /print/receipt/[id] | payments:read | /receipts/:id | A4 half page, two copies. Letterhead and PrintButton |
| /print/report-card/[id], /print/report-cards?exam&section | exams:read | /report-cards | One A4 page per student, school and college layouts, signature lines |
| /print/certificate/[id] | certificates:read | /certificates/:id | A4 with Letterhead |
| /enquire/[slug] | public | /public/enquiry/:slug | Phone-first form, consent line, thank-you with number |

"Roles" above lists the defaults. Pages must check permissions with `can()`, not role names, so custom roles work.

The CSV must prefix a value starting with `=`, `+`, `-` or `@` with an apostrophe.

## 9. Navigation

HOME: admin, principal `/principal`; office `/office`; accounts `/accounts`; librarian `/library`; teacher `/teacher`; student `/student`; parent `/parent`.

Desk groups (item uses the resource in brackets): **Today** home, /approvals [staff_attendance, roles admin and principal], /attendance [attendance], /staff-attendance [staff_attendance], /substitutions [timetable] · **People** /enquiries, /students, /staff · **Learning** /timetable, /exams, /library · **Fees** /fees/collect [payments], /fees/dues, /fees/invoices [fees], /fees/receipts, /fees/claims [claims], /fees/structures · **School** /notices, /calendar, /transport, /certificates, /reports, /my-leave · **Setup** /setup/institution [settings], /setup/academics, /setup/promotion [academics], then base users, roles, activity, settings. Set `roles` on each item as in section 8, so teacher, student and parent see only their own items.

DOCK: teacher `/teacher, /teacher/attendance, /teacher/homework, /teacher/marks` · parent `/parent, /parent/attendance, /parent/homework, /parent/fees` · student `/student, /student/timetable, /student/homework, /student/results` · admin and principal `/principal, /attendance, /approvals, /students` · office `/office, /enquiries, /students, /attendance` · accounts `/accounts, /fees/collect, /fees/dues, /fees/receipts` · librarian `/library, /students, /notices, /my-leave`.

## 10. Demo data (`scripts/demo.ts`)

Two orgs. The script is safe to repeat, never calls `sendMessage`, refuses to run when NODE_ENV is production, and reads the password for all demo logins from env `DEMO_PASSWORD`. Fictional names only; phones `90000 0xxxx`; emails end in `.example`.

**Aravali Vidya School (demo)**, type school. Year 2026-27 (2026-04-01 to 2027-03-31).
- Stages: Foundational (Class 1, 2; descriptors), Preparatory (3, 4, 5), Middle (6, 7, 8), Secondary (9, 10). Class 10 is final. `repeatAllowed` is false for all below Class 9 except 5 and 8.
- 8 sections: 1 A, 3 A, 5 A, 6 A, 7 A, 8 A, 8 B, 9 A. 24 students each, 16 sibling pairs, 6 RTE students, 40 bus riders on 2 routes.
- 18 staff, 14 of them teaching. Full timetable for every section with no clashes. One teacher on approved leave today with one lesson covered and the rest open.
- Attendance for the last 30 working days, about 93% present, 4 students below 75%. Today marked for 5 sections, open for 3, including the demo teacher's class 8 B.
- CBSE-style grading scale from PRD section 1, pass 33. Periodic Test 1 published; Half-yearly in marks_open with 8 B Maths half entered.
- Fee heads Tuition (rteExempt), Annual charges, Exam. Four quarterly installments; three billed. About 70% paid, the rest partial or overdue, 2 UPI claims waiting. Late fee ₹20 a day after 5 days, cap ₹500.
- 14 enquiries over all stages, 4 to call today. 6 notices, 8 calendar entries, 10 homework items, 40 books, 12 issues (3 overdue), 3 certificates, 3 pending leaves, 1 correction.

**Aravali Degree College (demo)**, type college. Same year. Programmes BCom (Commerce) and BCA (Computer Applications), Semesters 1 to 6. Sections: Semester 1 A and 3 A of each, 20 students each. 8 staff. Subjects with credits totalling 20 a semester, one elective pair in Semester 3. Period attendance for 15 working days. A 10-point scale. Semester 1 results published for the Semester 3 students, held in closed Semester 1 sections of 2025-26. Semester fees, half paid.

Logins, one per role in the school: admin, principal, office, accounts, librarian, teacher (class teacher of 8 B, teaches Maths), student (in 8 B), parent (one child in 8 B, one in 3 A). In the college: admin, teacher, student. Print the emails, not the password.
