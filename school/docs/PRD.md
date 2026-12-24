# RetelFlow School: product requirements (v1)

Working name. For Indian private schools and degree colleges of roughly 200 to 2,000 students. Checked December 2026.

## 1. Market

| Product | Sells | Published price | Mobile and review signals |
| --- | --- | --- | --- |
| [Fedena](https://fedena.com/pricing-and-plans) | Core, standard, premium and ultimate module bundles | ₹50,000, ₹75,000 and ₹1,00,000 a year + GST; Enterprise on quote | A reviewer says paid fees did not show at once ([Play](https://play.google.com/store/apps/details?id=com.fedena.app)) ‡ |
| [Entab CampusCare](https://www.capterra.com/p/175717/CampusCare/) | School ERP plus family app | None | [App Store](https://apps.apple.com/in/app/campuscare-10x/id1611283814) 3.7 from 1.1k ratings; reviews mention lag, crashes, homework not loading, repeat logins |
| [Teachmint](https://capterra.com/p/163105/Teachmint/) | ERP, LMS | Capterra: from $5 per user a year; other listings differ ‡ | Good ratings; one review calls integration slow ‡ |
| [MyClassboard](https://www.g2.com/products/myclassboard/reviews) | Fees, HR, payroll, scheduling | Listings conflict | G2 4.1 from 4 reviews; "bit slow" ‡ |
| [Edunext](https://www.softwaresuggest.com/edunext/reviews) | Admission, homework, hostel, Tally link | None | 4.7 from 24 reviews; cons listed: complex views, slow setup, limited notifications, app instability |
| [Classe365](https://www.capterra.com/p/135075/Classe365/pricing) | SIS, LMS, CRM | From $100 a month for up to 100 students; paid add-ons ‡ | Reviewers find the app weaker than the web version ‡ |
| [Vidyalaya](https://www.capterra.in/software/142375/vidyalaya) | School ERP | Capterra: from ₹7,500; GetApp differs ‡ | 4.9 from 38; some call it costly ‡ |
| [Skolaro](https://apps.apple.com/in/app/skolaro/id1131032623) | School ERP, LMS | None | Notifications stopped after an update ‡ |
| [MasterSoft](https://www.g2.com/products/mastersoft-student-information-system/reviews) | 30+ college modules | None | G2 3.4 from 5; app weaker than web ‡ |

‡ Read in a search summary; the page itself was not opened. Review samples are small, so treat them as signals, not proof.

### Rules we design around
- **Grades.** Listings show CBSE Class 9 bands from A1 (91-100) to D (33-40) ([Careers360](https://school.careers360.com/boards/cbse/cbse-grading-system)), and an 80 + 20 split. Our editable default: A1 91, A2 81, B1 71, B2 61, C1 51, C2 41, D 33, E below; the middle bands need a check against a CBSE circular. Class 10 board grades are relative and are not computed here.
- **Holistic progress cards** exist for the foundational, preparatory and middle stages ([CBSE resources](https://cbseacademic.nic.in/hpc-resources.html)). v1 records skill levels and remarks. It is not the official HPC format, and we must not claim so.
- **75% attendance** for CBSE Class 10 and 12 board eligibility ([CBSE, Aug 2025](https://www.cbse.gov.in/cbsenew/documents/Strict_Compliance_attendance_Eligibility_05082025.pdf)).
- **Holding back.** The 2024 RTE amendment covers Classes 5 and 8, with a re-exam within two months ([ministry](https://dsel.education.gov.in/sites/default/files/rte/rte-amendment.pdf)). States differ, so it is a setting per class.
- **RTE 12(1)(c):** 25% entry-level seats, free ([PRS](https://prsindia.org/theprsblog/supreme-court-upholds-25-reservation-in-private-schools)). Exempt heads are never billed, and teachers do not see the category.
- **APAAR.** In July 2026 the Supreme Court directed that the consent form carry a refuse option ([LiveLaw](https://www.livelaw.in/top-stories/supreme-court-directs-centre-cbse-to-amend-apaar-consent-form-to-give-opt-outrefuse-option-restricts-third-party-sharing-of-data-542873)). "Allow" and "Do not allow" are equal buttons.
- **DPDP.** Schools may track children only for education and safety ([Fourth Schedule](https://www.dpdpa.com/schedule/schedule4.html)); main duties are reported to start 13 May 2027. We record consent, store no Aadhaar number, show no advertising.
- **Colleges.** 20 credits a semester, 160 for a four-year degree under the credit framework ([Careers360](https://news.careers360.com/what-national-credit-framework-ugc-chairman-explains-credit-system-education-nep-school-phd-foreign-universities/amp)). Universities use different grade cut-offs, so the college scale is editable.

**Not confirmed:** whether NAAC's binary accreditation is live (a [December 2025 notice](https://www.caluniv.ac.in/IQAC-INRF/files/validity_ext_notice.pdf) still says proposed), the current UDISE+ field list, whether APAAR forms have changed in practice, official DPDP gazette wording, UGC cut-offs, and competitor prices marked conflicting. Get legal review before making compliance claims.

## 2. Gaps and our answer

| Gap seen | What we offer |
| --- | --- |
| Phone apps are the weak version of the web product | Teacher, parent and student screens designed for the phone first, with nothing missing |
| Slow, crashing apps and repeat logins | A web app with no store update; homes open with data from one call |
| Fees paid but not shown | UPI link, parent sends the UTR, both sides see "waiting" until confirmed |
| Many modules, complex views | One home per role showing today's work |
| Notifications late or unreliable | In-app record always, WhatsApp when connected, never twice for one absence |
| Prices hidden or conflicting | Publish ours |

Substitutions and consent records are our judgement, not a claim that rivals lack them.

## 3. Positioning

**The school register that fits in a teacher's hand.** Attendance, homework, marks and fees done on a phone in seconds, with a proper desk for the office.

## 4. Users and their day

- **Teacher.** On her feet, one hand free. Marks 8 B at 8:05, sees she covers 7 A in period 4, sets homework, enters marks in the bus.
- **Parent.** Opens the app for one minute. Did my child reach class, what is due, what do I owe.
- **Student.** Next class, homework, results.
- **Principal.** 8:30: which classes are not marked, who is away, what needs approval.
- **Front office.** Enquiry calls, walk-ins, covers, certificates.
- **Accounts.** A queue at the counter. Finds a student, collects, prints, next. Confirms UPI claims.
- **Librarian, administrator.** Issue and return; setup, logins, permissions.

## 5. Scope

**In v1:** academic years; stages/programmes, classes/semesters, sections, subjects, electives, credits; school or college mode by one setting; enquiry to enrolment with a public form; students, guardians, siblings, consent; staff, assignments, staff attendance, leave; timetable with clash checks and substitutions; student attendance with lock and corrections; homework; exams, marks, weighted results, printed report cards and grade sheets; fee structures, concessions, invoices, late fee, receipts, UPI claims, dues, reminders; notices with acknowledgement; calendar; transport routes; a small library; bonafide, character and transfer certificates; promotion; six reports with CSV.

**Later, not in v1:** biometric and RFID devices, live classes, payroll, payment gateway, GPS tracking, hostel, mess, online exams, file uploads, the official HPC format, UDISE+/DigiLocker/ABC links, NAAC reports, advance payments, Tally export, Hindi interface, native apps, one login shared by a staff member who is also a parent.

## 6. Permissions

R read, C create, U update, D delete. Teachers see only their classes; families see only their own child. Exact row rules are in CONTRACT section 4. Admin has everything.

| Resource | Principal | Office | Accounts | Librarian | Teacher | Student | Parent |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Enquiries | RU | RCUD | - | - | - | - | - |
| Students | RU | RCU | R | R | R | R | R |
| Certificates | RC | RC | R | - | - | - | - |
| Staff | RCU | R | R | R | - | - | - |
| Academics | RCU | R | R | R | R | - | - |
| Timetable, covers | RCUD | RCUD | - | - | R | R | R |
| Attendance | RCU | R | - | - | RCU | R | R |
| Staff attendance | RCU | RCU | - | - | - | - | - |
| Leave | RCU | RC | RC | RC | RCU | R | RC |
| Homework | R | - | - | - | RCUD | R | R |
| Exams, results | RCUD | R | - | - | R | R | R |
| Marks | RU | - | - | - | RCU | - | - |
| Fees | R | - | RCUD | - | - | R | R |
| Payments | R | - | RCUD | - | - | R | R |
| UPI claims | R | - | RU | - | - | RC | RC |
| Notices | RCUD | RCU | R | R | RC | R | R |
| Transport | R | RCUD | R | - | - | - | - |
| Library | R | R | - | RCUD | R | R | R |
| Reports | R | R | R | - | - | - | - |
| Users, roles, settings, activity | R | - | - | - | - | - | - |

### Key flows, taps from home

| Flow | Taps |
| --- | --- |
| Teacher marks a class of 40 with 2 absent | 4: Take attendance, two names, Save. Target under 20 seconds |
| Teacher sets homework | 4 plus typing: Homework, New, section, Send |
| Teacher enters marks | 2, then number and Next |
| Parent checks today | 0 |
| Parent applies for leave | 3 plus reason |
| Parent pays by UPI | 2 to open the UPI app, then UTR and Send |
| Office covers a lesson | 2: Covers, suggested teacher |
| Accounts collects a full due | 3: pick student, mode, Collect. Print is 1 more |

## 7. Theme: "Exercise book"

**Signature.** The Indian ruled exercise book. A red margin line runs down the main list on each home; periods, roll numbers and dates sit left of it, content on ruled lines to the right. Saving attendance draws one ink tick across the margin (about 400ms, after the save, never blocking it). Use the margin once per screen. Desk tables use ruled rows only.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--background` | #F1F5FB | #121C31 | Page |
| `--card` | #FFFFFF | #1A2740 | Sheets |
| `--foreground` | #14213D | #E8EEF9 | Text |
| `--muted-foreground` | #53607C | #A3B2CC | Secondary text |
| `--border` | #D3DDEC | #2E3F5E | Edges |
| `--rule` | #C9D8EE | #273752 | Ruled lines |
| `--margin` | #D8434E | #FF7C84 | Margin line only, not text |
| `--primary` / `--primary-foreground` | #2152C4 / #FFFFFF | #8DB4FF / #0E1A33 | Ink: actions, links |
| `--marker` / `--marker-foreground` | #FFD24A / #3D2C00 | #FFD866 / #2E2200 | Highlighter: now, today |
| `--success` | #1B7548 | #6FD3A0 | Present, paid |
| `--warning` | #8F5400 | #F5B94D | Late, partial |
| `--destructive` | #BF2F3B | #FF8B91 | Absent, overdue |

Listed text pairs calculate above 4.5:1. Other shadcn variables derive from these.

**Fonts (Google).** Anek Latin 600-700 for headings and large numbers: an Indian family with a Devanagari sibling for a later Hindi version. Noto Sans 400-600 for body and tables, with tabular figures.

Glass on phone bars only. Desks stay nearly still.

## 8. Risks

- **Money without transactions.** Idempotency keys, conditional updates and resumable steps are written in CONTRACT 7.9 and need testing first.
- **UPI claims rest on a human check.** Accounts must match the UTR in the bank statement before confirming.
- **WhatsApp needs a provider, approved templates and a per-message cost.** Without it, alerts stay in the app.
- **Poor signal in classrooms.** Attendance drafts stay on the phone and retry safely, but the page needs a connection to open.
- **Children's data.** Compliance wording needs a lawyer before sales use it.
- **Switching cost.** Bulk import of students is not in v1. It is the first thing to add before a real rollout.
