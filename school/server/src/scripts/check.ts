import "dotenv/config";
import { AsyncLocalStorage } from "async_hooks";
import mongoose, { type Types } from "mongoose";
import { addDays, today, weekday } from "../utils/time";

/*
 * Live test of the running server. Works only on a local database whose name ends in _review:
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_school_review PORT=5201 npx tsx src/scripts/demo.ts
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_school_review PORT=5201 npx tsx src/index.ts
 *   MONGODB_URI=mongodb://127.0.0.1:27017/rft_school_review PORT=5201 npx tsx src/scripts/check.ts
 * It adds its own classes, students and invoices, so it can run again on the same data.
 */

type Json = any;
type Reply = { status: number; data: Json; message: string };
type Call = (method: string, path: string, body?: unknown) => Promise<Reply>;

const API = `http://127.0.0.1:${process.env.PORT}/api`;
const NOBODY = "0123456789abcdef01234567";
const TAG = Date.now().toString(36);
const DAY = today();
const oid = (value: unknown) => new mongoose.Types.ObjectId(String(value));

let passed = 0;
let seq = 0;
const failures: string[] = [];
/** Parts run side by side, so each one counts its own failures. */
const current = new AsyncLocalStorage<{ failed: number }>();
const uid = (name = "key") => `${name}-${TAG}-${++seq}`;
const phone = () => `7${String(Date.now()).slice(-5)}${String(++seq).padStart(4, "0")}`;

function check(name: string, good: unknown, detail: unknown = "") {
  if (good) passed++;
  else {
    failures.push(name);
    const own = current.getStore();
    if (own) own.failed++;
    console.log(`FAIL  ${name}${detail === "" ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 400)}`);
  }
}
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);
/** Refused with a message a person can read. */
const refused = (name: string, r: Reply, ...codes: number[]) => check(name, (codes.length ? codes.includes(r.status) : r.status >= 400 && r.status < 500) && r.message.length > 3, `${r.status} ${r.message}`);

async function part(name: string, run: () => Promise<void>) {
  const [own, start] = [{ failed: 0 }, Date.now()];
  await current.run(own, () => run().catch((err) => check(`${name} finished`, false, err instanceof Error ? (err.stack ?? err.message) : String(err))));
  console.log(`${own.failed === 0 ? "pass" : "FAIL"}  ${name} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
}

async function send(token: string, method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`${API}${path}`, {
    method,
    // The address differs per call only so that this script does not trip the request limit.
    headers: { "Content-Type": "application/json", "X-Forwarded-For": `10.1.${(++seq >> 8) % 250}.7`, ...(token && { Authorization: `Bearer ${token}` }) },
    signal: AbortSignal.timeout(20_000),
    body: method === "GET" ? undefined : typeof body === "string" ? body : JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as Json;
  if (res.status >= 500) check(`${method} ${path} does not crash`, false, `${res.status} ${JSON.stringify(body) ?? ""}`);
  return { status: res.status, data: json.data, message: json.message ?? "" };
}

async function login(identifier: string): Promise<Call> {
  const r = await send("", "POST", "/auth/login", { identifier, password: process.env.DEMO_PASSWORD });
  if (r.status !== 200) throw new Error(`Could not sign in as ${identifier}. Load the demo data first.`);
  return (method, path, body) => send(r.data.accessToken, method, path, body);
}

/** The data of a call that has to work. */
async function must(call: Call, method: string, path: string, body?: unknown): Promise<Json> {
  const r = await call(method, path, body);
  if (r.status >= 300) throw new Error(`${method} ${path} gave ${r.status} ${r.message}`);
  return r.data;
}

async function each<T>(items: T[], run: (item: T) => Promise<unknown>, width = 12) {
  const queue = [...items];
  await Promise.all(Array.from({ length: width }, async () => { for (let next = queue.shift(); next !== undefined; next = queue.shift()) await run(next); }));
}
const times = <T>(n: number, run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(i)));

const rows = (name: string) => mongoose.connection.db!.collection(name);
const good = (replies: Reply[]) => replies.filter((r) => r.status < 300);
const names = (list: Json[]) => new Set(list.map((x) => String(x)));

// ── Access ──────────────────────────────────────────────────

const ROLES = ["admin", "principal", "office", "accounts", "librarian", "teacher", "student", "parent"] as const;
type RoleKey = (typeof ROLES)[number];

/** The matrix of the contract, in the order of ROLES. */
const MATRIX: Record<string, string[]> = Object.fromEntries(
  `enquiries RCUD RU RCUD - - - - -
students RCUD RU RCU R R R R R
certificates RCUD RC RC R - - - -
staff RCUD RCU R R R - - -
academics RCUD RCU R R R R - -
timetable RCUD RCUD RCUD - - R R R
attendance RCUD RCU R - - RCU R R
staff_attendance RCUD RCU RCU - - - - -
leaves RCUD RCU RC RC RC RCU R RC
homework RCUD R - - - RCUD R R
exams RCUD RCUD R - - R R R
marks RCUD RU - - - RCU - -
fees RCUD R - RCUD - - R R
payments RCUD R - RCUD - - R R
claims RCUD R - RU - - RC RC
notices RCUD RCUD RCU R R RC R R
transport RCUD R RCUD R - - - -
library RCUD R R - RCUD R R R
reports RCUD R R R - - - -
users RCUD R - - - - - -
roles RCUD R - - - - - -
settings RCUD R - - - - - -
activity RCUD R - - - - - -`.split("\n").map((line) => [line.split(" ")[0], line.split(" ").slice(1)]),
);

/** method path permission scope. Scope: O whole organisation only, T also teachers, A everyone with the permission, ? decided by the row. */
const ENDPOINTS = `PATCH /institution settings:U O
GET /academics/setup academics:R T
POST /academics/years academics:C O
PATCH /academics/years/:id academics:U O
POST /academics/years/:id/activate academics:U O
POST /academics/years/:id/copy-sections academics:C O
POST /academics/programmes academics:C O
PATCH /academics/programmes/:id academics:U O
DELETE /academics/programmes/:id academics:D O
POST /academics/levels academics:C O
PATCH /academics/levels/:id academics:U O
DELETE /academics/levels/:id academics:D O
POST /academics/sections academics:C O
PATCH /academics/sections/:id academics:U O
DELETE /academics/sections/:id academics:D O
POST /academics/subjects academics:C O
PATCH /academics/subjects/:id academics:U O
DELETE /academics/subjects/:id academics:D O
POST /academics/scales academics:C O
PATCH /academics/scales/:id academics:U O
DELETE /academics/scales/:id academics:D O
GET /academics/assignments academics:R T
PUT /academics/assignments academics:U O
GET /enquiries enquiries:R O
POST /enquiries enquiries:C O
GET /enquiries/:id enquiries:R O
PATCH /enquiries/:id enquiries:U O
DELETE /enquiries/:id enquiries:D O
POST /enquiries/:id/notes enquiries:U O
POST /students students:C O
GET /students students:R A
GET /students/:id students:R A
PATCH /students/:id students:U A
PUT /students/:id/guardians students:U O
PATCH /students/:id/enrolment students:U O
PUT /students/:id/transport transport:U O
PUT /students/:id/consent students:R ?
POST /students/:id/login students:C O
POST /guardians/:id/login students:C O
POST /staff/:id/login users:C O
GET /staff staff:R O
POST /staff staff:C O
GET /staff/:id staff:R O
PATCH /staff/:id staff:U O
POST /staff/:id/leave-service staff:U O
GET /staff-attendance staff_attendance:R O
PUT /staff-attendance staff_attendance:U O
GET /leaves/staff leaves:R A
POST /leaves/staff leaves:C ?
POST /leaves/staff/:id/decide leaves:U+staff_attendance:U O
GET /leaves/student leaves:R A
POST /leaves/student leaves:C ?
POST /leaves/student/:id/decide leaves:U T
POST /leaves/:id/cancel leaves:C A
GET /timetable timetable:R A
PUT /timetable/entry timetable:U O
DELETE /timetable/entry/:id timetable:D O
GET /timetable/day timetable:R A
GET /substitutions timetable:U O
PUT /substitutions timetable:U O
GET /attendance/sheet attendance:R T
PUT /attendance/sheet attendance:U T
GET /attendance/day attendance:R T
GET /attendance/student/:id attendance:R A
GET /attendance/corrections attendance:R T
POST /attendance/corrections attendance:U ?
POST /attendance/corrections/:id/decide attendance:U O
GET /homework homework:R A
POST /homework homework:C T
GET /homework/:id homework:R A
PATCH /homework/:id homework:U T
DELETE /homework/:id homework:D T
PUT /homework/:id/statuses homework:U T
PUT /homework/:id/mine homework:R ?
GET /exams exams:R A
POST /exams exams:C O
GET /exams/:id exams:R A
PATCH /exams/:id exams:U O
DELETE /exams/:id exams:D O
POST /exams/:id/papers exams:U O
PATCH /exams/:id/papers/:id exams:U O
POST /exams/:id/status exams:U O
GET /marks/papers marks:R T
GET /marks/papers/:id marks:R T
PUT /marks/papers/:id marks:U T
GET /marks/remarks marks:R T
PUT /marks/remarks marks:U T
GET /papers/upcoming exams:R A
GET /report-cards exams:R A
GET /report-cards/print exams:R A
GET /report-cards/:id exams:R A
GET /fees/setup fees:R O
POST /fees/heads fees:C O
PATCH /fees/heads/:id fees:U O
DELETE /fees/heads/:id fees:D O
POST /fees/structures fees:C O
PATCH /fees/structures/:id fees:U O
DELETE /fees/structures/:id fees:D O
POST /fees/structures/:id/generate fees:C O
GET /fees/concessions fees:R O
POST /fees/concessions fees:C O
PATCH /fees/concessions/:id fees:U O
GET /fees/invoices fees:R A
POST /fees/invoices fees:C O
POST /fees/invoices/:id/cancel fees:D O
POST /fees/invoices/:id/waive payments:U O
GET /fees/account/:id fees:R A
GET /fees/dues payments:R O
POST /fees/reminders payments:C O
POST /receipts payments:C O
GET /receipts payments:R A
GET /receipts/:id payments:R A
POST /receipts/:id/cancel payments:D O
GET /claims claims:R A
POST /claims claims:C A
POST /claims/:id/decide claims:U+payments:C O
GET /notices notices:R A
POST /notices notices:C T
PATCH /notices/:id notices:U O
DELETE /notices/:id notices:D O
POST /notices/:id/read notices:R A
POST /calendar notices:C O
PATCH /calendar/:id notices:U O
DELETE /calendar/:id notices:D O
GET /transport/routes transport:R O
GET /transport/routes/:id transport:R O
POST /transport/routes transport:C O
PATCH /transport/routes/:id transport:U O
DELETE /transport/routes/:id transport:D O
GET /library/books library:R A
POST /library/books library:C O
PATCH /library/books/:id library:U O
DELETE /library/books/:id library:D O
GET /library/issues library:R A
POST /library/issues library:C O
POST /library/issues/:id/return library:U O
GET /certificates certificates:R O
POST /certificates certificates:C O
GET /certificates/:id certificates:R O
GET /promotion academics:U O
POST /promotion academics:U O
GET /home/teacher attendance:R ?
GET /home/student students:R ?
GET /home/parent students:R ?
GET /home/principal reports:R+attendance:R O
GET /home/office enquiries:R O
GET /home/accounts payments:R O
GET /home/library library:U O
GET /reports/attendance reports:R+attendance:R O
GET /reports/admissions reports:R+enquiries:R O
GET /reports/collection reports:R+payments:R O
GET /reports/dues reports:R+payments:R O
GET /reports/results reports:R+exams:R O
GET /reports/records reports:R+students:U O
GET /users users:R A
POST /users users:C A
PATCH /users/:id users:U A
GET /roles roles:R A
POST /roles roles:C A
PATCH /roles/:id roles:U A
DELETE /roles/:id roles:D A
GET /org settings:R A
PATCH /org settings:U ?
GET /activity activity:R A
GET /login-history activity:R A
GET /messages activity:R A`.split("\n").map((line) => {
  const [method, path, needs, scope] = line.split(" ");
  return { method, path, needs: needs.split("+").map((n) => n.split(":")), scope };
});

async function roleAccess(as: Record<RoleKey, Call>) {
  const holds = (role: RoleKey, needs: string[][]) => needs.every(([resource, letter]) => MATRIX[resource][ROLES.indexOf(role)].includes(letter));
  const jobs = ENDPOINTS.flatMap((e) => ROLES.map((role) => ({ ...e, role })));
  await each(jobs, async ({ method, path, needs, scope, role }) => {
    const family = role === "student" || role === "parent";
    const kept = holds(role, needs) && !(scope === "O" && (family || role === "teacher"));
    // The settings call with nothing in it changes nothing, and every other write names a record that does not exist.
    const r = await as[role](method, path.replaceAll(":id", NOBODY));
    const label = `${role} ${method} ${path}`;
    if (!kept) refused(`${label} is refused`, r, 403);
    else if (scope === "T" && family) refused(`${label} is refused`, r, 403, 404);
    else if (scope !== "?") check(`${label} is allowed`, r.status !== 403, `${r.status} ${r.message}`);
  }, 24);
  await each(ENDPOINTS, async ({ method, path }) => refused(`no login ${method} ${path}`, await send("", method, path.replaceAll(":id", NOBODY)), 401), 24);
}

// ── Row scope ───────────────────────────────────────────────

async function familyScope(as: Record<RoleKey, Call>, org: Types.ObjectId) {
  const kids = ((await must(as.parent, "GET", "/students")).items as Json[]).map((s) => String(s._id));
  const self = ((await must(as.student, "GET", "/students")).items as Json[]).map((s) => String(s._id));
  same("the demo parent has two children", kids.length, 2);
  same("a student sees only their own record", self.length, 1);
  const mine = await rows("enrolments").findOne({ org, student: oid(self[0]), status: "active" });
  const card = (student: Json, exam: Json) => rows("reportcards").findOne({ org, student, exam });
  const published = await rows("exams").findOne({ org, status: "published" });
  const open = await rows("exams").findOne({ org, status: "marks_open", sections: mine!.section });
  const others = (await rows("enrolments").find({ org, section: mine!.section, status: "active", student: { $nin: [...kids, ...self].map(oid) } }).toArray()).map((e) => e.student);
  const paid = await rows("receipts").findOne({ org, student: { $in: others }, status: "posted" });
  const other = paid!.student as Types.ObjectId;
  const [invoice, otherCard, foreign, someTeacher] = await Promise.all([
    rows("invoices").findOne({ org, student: other }),
    card(other, published!._id),
    rows("homeworks").findOne({ org, section: { $nin: (await rows("enrolments").find({ org, student: { $in: kids.map(oid) }, status: "active" }).toArray()).map((e) => e.section) } }),
    rows("staffs").findOne({ org, kind: "teaching" }),
  ]);
  const ownHomework = await rows("homeworks").findOne({ org, section: mine!.section });

  for (const [who, call, allowed] of [["parent", as.parent, kids], ["student", as.student, self]] as const) {
    const swaps: [string, string, unknown?][] = [
      ["GET", `/students/${other}`], ["GET", `/attendance/student/${other}`], ["GET", `/fees/account/${other}`], ["GET", `/fees/invoices?student=${other}`], ["GET", `/receipts?student=${other}`],
      ["GET", `/receipts/${paid!._id}`], ["GET", `/claims?student=${other}`], ["GET", `/report-cards?student=${other}`], ["GET", `/report-cards/${otherCard!._id}`], ["GET", `/leaves/student?student=${other}`],
      ["GET", `/homework?student=${other}`], ["GET", `/homework/${foreign!._id}`], ["GET", `/homework/${ownHomework!._id}?student=${other}`], ["GET", `/papers/upcoming?student=${other}`], ["GET", `/timetable?student=${other}`],
      ["GET", `/timetable?section=${foreign!.section}`], ["GET", `/timetable?teacher=${someTeacher!._id}`], ["GET", `/timetable/day?student=${other}`], ["GET", `/library/issues?borrower=${other}`], ["GET", `/exams/${open!._id}`],
      ["PUT", `/homework/${ownHomework!._id}/mine`, { student: other, done: true }], ["PUT", `/homework/${foreign!._id}/mine`, { student: allowed[0], done: true }], ["PUT", `/students/${other}/consent`, { dataConsent: "refused" }],
      ["POST", "/claims", { student: other, amountPaise: 100, utr: "123456789012", paidOn: DAY }],
      ...(who === "parent" ? ([["GET", `/home/parent?student=${other}`], ["POST", "/leaves/student", { student: other, from: DAY, to: DAY, reason: "Not mine" }]] as [string, string, unknown?][]) : []),
    ];
    await each(swaps, async ([method, path, body]) => refused(`${who} cannot reach another student: ${method} ${path.replace(/[a-f\d]{24}/g, ":id")}`, await call(method, path, body), 404));

    const own = names(allowed);
    for (const path of ["/students", "/fees/invoices", "/receipts", "/claims", "/report-cards", "/leaves/student", "/library/issues"]) {
      const { items } = await must(call, "GET", `${path}?limit=100`);
      const ids = (items as Json[]).map((i) => String(path === "/students" ? i._id : (i.student ?? i.borrower)._id));
      check(`${who} list ${path} holds only their own`, ids.every((i) => own.has(i)), ids);
    }
    const detail = await must(call, "GET", `/students/${allowed[0]}`);
    check(`${who} never sees category or PEN`, !["socialCategory", "feeCategory", "penNumber"].some((k) => k in detail), Object.keys(detail));
  }
  refused("a student cannot ask for leave", await as.student("POST", "/leaves/student", { student: self[0], from: DAY, to: DAY, reason: "Test" }), 403);
  refused("a student cannot answer consent", await as.student("PUT", `/students/${self[0]}/consent`, { dataConsent: "refused" }), 403);

  // Results stay hidden until published, and again when they are taken back.
  const kid = String((await rows("enrolments").findOne({ org, section: mine!.section, status: "active", student: { $in: kids.map(oid) } }))!.student);
  await must(as.admin, "PUT", "/marks/remarks", { exam: open!._id, section: mine!.section, rows: [self[0], kid].map((student) => ({ student, remark: "Draft remark" })) });
  for (const [who, call, child] of [["parent", as.parent, kid], ["student", as.student, self[0]], ["teacher", as.teacher, self[0]]] as const) {
    const draft = await card(oid(child), open!._id);
    refused(`${who} cannot open an unpublished card`, await call("GET", `/report-cards/${draft!._id}`), 404);
    const listed = (await must(call, "GET", `/report-cards?student=${child}&limit=100`)).items as Json[];
    check(`${who} list leaves out an unpublished result`, listed.length > 0 && listed.every((c) => c.exam._id !== String(open!._id)));
  }
  const done = await card(oid(kid), published!._id);
  same("a published card opens for the family", (await as.parent("GET", `/report-cards/${done!._id}`)).status, 200);
  await must(as.admin, "POST", `/exams/${published!._id}/status`, { status: "marks_open" });
  refused("a result taken back is hidden at once", await as.parent("GET", `/report-cards/${done!._id}`), 404);
  const home = await must(as.parent, "GET", `/home/parent?student=${kid}`);
  check("the family home leaves out a result taken back", home.selected.latestResult === null || home.selected.latestResult.exam._id !== String(published!._id));
  await must(as.admin, "POST", `/exams/${published!._id}/status`, { status: "published" });
  same("it opens again after publishing", (await as.parent("GET", `/report-cards/${done!._id}`)).status, 200);

  // Notices for another section
  const notice = await must(as.admin, "POST", "/notices", { title: "Other class only", body: "Test", audience: "sections", sections: [foreign!.section], clientKey: uid("notice") });
  check("a notice for another class is not listed", !names(((await must(as.parent, "GET", "/notices?limit=100")).items as Json[]).map((n) => n._id)).has(notice._id));
  refused("a notice for another class cannot be marked read", await as.parent("POST", `/notices/${notice._id}/read`), 404);
}

async function teacherScope(as: Record<RoleKey, Call>, org: Types.ObjectId) {
  const home = await must(as.teacher, "GET", "/home/teacher");
  const me = oid(home.staff._id);
  const own = names([...home.classTeacherOf.map((s: Json) => s._id), ...home.teaches.map((t: Json) => t.section._id)]);
  const classOf = names(home.classTeacherOf.map((s: Json) => s._id));
  const sections = await rows("sections").find({ org, status: "active" }).toArray();
  const strange = sections.find((s) => !own.has(String(s._id)) && s.classTeacher)!;
  const pupil = (await rows("enrolments").findOne({ org, section: strange._id, status: "active" }))!.student;
  const guardian = (await rows("students").findOne({ _id: pupil }))!.guardians[0].guardian;
  const leave = (await rows("leaves").insertOne({ org, kind: "student", student: pupil, staff: null, type: null, from: DAY, to: DAY, days: 1, reason: "Test", status: "pending", requestedBy: guardian, decidedBy: null, decisionNote: "", createdAt: new Date(), updatedAt: new Date() })).insertedId;
  const [homework, assignments, exam, someone] = await Promise.all([
    rows("homeworks").findOne({ org, teacher: { $ne: me } }),
    rows("teachingassignments").find({ org, teacher: me }).toArray(),
    rows("exams").findOne({ org, status: "marks_open" }),
    rows("staffs").findOne({ org, _id: { $ne: me }, kind: "teaching" }),
  ]);
  const taught = new Set(assignments.map((a) => `${a.section}|${a.subject}`));
  const papers = await rows("exampapers").find({ org, exam: exam!._id }).toArray();
  const closedPaper = papers.find((p) => own.has(String(p.section)) && !taught.has(`${p.section}|${p.subject}`))!;
  const onlyTaught = [...own].find((s) => !classOf.has(s));

  const swaps: [string, string, unknown?][] = [
    ["GET", `/students/${pupil}`], ["GET", `/attendance/student/${pupil}`], ["GET", `/attendance/sheet?section=${strange._id}&date=${DAY}`],
    ["PUT", "/attendance/sheet", { section: strange._id, date: DAY, period: 0, version: null, clientKey: uid(), exceptions: [] }],
    ["GET", `/leaves/student?student=${pupil}`], ["POST", `/leaves/student/${leave}/decide`, { status: "approved" }],
    ["GET", `/homework/${homework!._id}`], ["PATCH", `/homework/${homework!._id}`, { title: "Taken over" }], ["DELETE", `/homework/${homework!._id}`], ["PUT", `/homework/${homework!._id}/statuses`, { rows: [] }],
    ["POST", "/homework", { sections: [closedPaper.section], subject: closedPaper.subject, title: "Not my subject", dueOn: DAY, clientKey: uid() }],
    ["GET", `/marks/papers/${closedPaper._id}`], ["PUT", `/marks/papers/${closedPaper._id}`, { rows: [] }],
    ["GET", `/marks/remarks?exam=${exam!._id}&section=${strange._id}`], ["PUT", "/marks/remarks", { exam: exam!._id, section: strange._id, rows: [] }],
    ["GET", `/report-cards?section=${strange._id}`], ["GET", `/report-cards?student=${pupil}`], ["GET", `/report-cards/print?exam=${exam!._id}&section=${strange._id}`],
    ["GET", `/timetable?section=${strange._id}`], ["GET", `/timetable?teacher=${someone!._id}`], ["GET", `/timetable?student=${pupil}`],
    ["POST", "/notices", { title: "Not my class", body: "Test", audience: "sections", sections: [strange._id], clientKey: uid("notice") }],
    ...(onlyTaught ? ([["GET", `/report-cards/print?exam=${exam!._id}&section=${onlyTaught}`], ["GET", `/marks/remarks?exam=${exam!._id}&section=${onlyTaught}`]] as [string, string][]) : []),
  ];
  await each(swaps, async ([method, path, body]) => refused(`teacher cannot reach another class: ${method} ${path.replace(/[a-f\d]{24}/g, ":id")}`, await as.teacher(method, path, body), 404));
  refused("a teacher cannot write to everyone", await as.teacher("POST", "/notices", { title: "All", body: "Test", audience: "everyone", clientKey: uid("notice") }), 403);

  const listed = (await must(as.teacher, "GET", "/students?limit=100")).items as Json[];
  check("a teacher lists only their own sections", listed.every((s) => own.has(s.section._id)));
  same("asking for another section lists nobody", (await must(as.teacher, "GET", `/students?section=${strange._id}`)).total, 0);
  check("a teacher never sees fees or category", listed.every((s) => s.duePaise === null) && !("feeCategory" in (await must(as.teacher, "GET", `/students/${listed[0]._id}`))));
  check("the register overview holds only their sections", ((await must(as.teacher, "GET", "/attendance/day")) as Json[]).every((s) => own.has(s.section._id)));
  check("exams show only their sections", ((await must(as.teacher, "GET", "/exams")) as Json[]).every((e) => e.sections.every((s: Json) => own.has(s._id))));
  check("report cards show only their sections", ((await must(as.teacher, "GET", "/report-cards?limit=100")).items as Json[]).every((c) => own.has(c.student.section._id)));
  await rows("leaves").deleteOne({ _id: leave });

  // Today's register: allowed on their own class unless the day is closed; earlier days are locked.
  const section = [...classOf][0];
  const past = await openDay(as.admin, section, -1);
  refused("a teacher cannot change an earlier day", await as.teacher("PUT", "/attendance/sheet", { section, date: past, period: 0, version: 1, clientKey: uid(), exceptions: [] }), 403);
}

// ── Two organisations ───────────────────────────────────────

const ID_PATHS: [string, string][] = [
  ["/academics/years/:id", "academicyears"], ["/academics/programmes/:id", "programmes"], ["/academics/levels/:id", "levels"], ["/academics/sections/:id", "sections"], ["/academics/subjects/:id", "subjects"], ["/academics/scales/:id", "gradingscales"],
  ["/academics/years/:id/activate", "academicyears"], ["/enquiries/:id", "enquiries"], ["/enquiries/:id/notes", "enquiries"], ["/students/:id", "students"], ["/students/:id/guardians", "students"], ["/students/:id/enrolment", "students"],
  ["/students/:id/transport", "students"], ["/students/:id/consent", "students"], ["/students/:id/login", "students"], ["/guardians/:id/login", "guardians"], ["/staff/:id", "staffs"], ["/staff/:id/login", "staffs"], ["/staff/:id/leave-service", "staffs"],
  ["/leaves/staff/:id/decide", "leaves"], ["/leaves/student/:id/decide", "leaves"], ["/leaves/:id/cancel", "leaves"], ["/timetable/entry/:id", "timetableentries"], ["/attendance/student/:id", "students"], ["/attendance/corrections/:id/decide", "attendancecorrections"],
  ["/homework/:id", "homeworks"], ["/homework/:id/statuses", "homeworks"], ["/exams/:id", "exams"], ["/exams/:id/papers", "exams"], ["/exams/:id/status", "exams"], ["/marks/papers/:id", "exampapers"], ["/report-cards/:id", "reportcards"],
  ["/fees/heads/:id", "feeheads"], ["/fees/structures/:id", "feestructures"], ["/fees/structures/:id/generate", "feestructures"], ["/fees/concessions/:id", "concessions"], ["/fees/invoices/:id/cancel", "invoices"], ["/fees/invoices/:id/waive", "invoices"],
  ["/fees/account/:id", "students"], ["/receipts/:id", "receipts"], ["/receipts/:id/cancel", "receipts"], ["/claims/:id/decide", "paymentclaims"], ["/notices/:id", "notices"], ["/notices/:id/read", "notices"], ["/calendar/:id", "calendarevents"],
  ["/transport/routes/:id", "transportroutes"], ["/library/books/:id", "books"], ["/library/issues/:id/return", "bookissues"], ["/certificates/:id", "certificates"], ["/users/:id", "users"], ["/roles/:id", "roles"],
];

async function snapshot(org: Types.ObjectId) {
  const list = await mongoose.connection.db!.listCollections().toArray();
  const parts = await Promise.all(list.map(async ({ name }) => (["loginhistories", "notifications", "activitylogs", "messages"].includes(name) ? "" : `${name}:${mongoose.mongo.BSON.serialize({ all: await rows(name).find({ org }).sort({ _id: 1 }).toArray() }).reduce((h, b) => (Math.imul(h, 31) + b) | 0, 7)}`)));
  return parts.sort().join("\n");
}

async function isolation(admin: Call, school: Types.ObjectId, college: Types.ObjectId, w: World) {
  const before = await snapshot(college);
  const body = { name: "Taken", title: "Taken", text: "x", status: "approved", reason: "Test", amountPaise: 100, fromYear: w.year, installment: NOBODY, leftOn: DAY, roleKey: "teacher", by: "Someone", dataConsent: "refused", rows: [], guardians: [], active: false };
  const one = new Map<string, unknown>();
  for (const [, name] of ID_PATHS) if (!one.has(name)) one.set(name, (await rows(name).findOne({ org: college }))?._id);
  const jobs = ID_PATHS.flatMap(([path, name]) =>
    ENDPOINTS.filter((e) => e.path === path).map((e) => {
      const value = path.endsWith("/status") ? { status: "marks_open" } : path.endsWith("/return") ? { status: "returned" } : path.startsWith("/claims") ? { status: "rejected", reason: "x" } : path.endsWith("/guardians") ? { guardians: [{ name: "X", phone: phone(), relation: "mother" }] } : { ...body, ...(path.startsWith("/users") && { status: "inactive" }) };
      return { method: e.method, path, id: one.get(name) ?? NOBODY, value };
    }),
  );
  await each(jobs, async ({ method, path, id, value }) => refused(`other organisation: ${method} ${path}`, await admin(method, path.replace(":id", String(id)), value), 404));

  const theirs = async (name: string, more = {}) => (await rows(name).findOne({ org: college, ...more }))?._id;
  const [level, section, subject, student, staff, head, year, scale, user, role, invoice, programme] = await Promise.all([
    theirs("levels"), theirs("sections", { status: "active" }), theirs("subjects"), theirs("students"), theirs("staffs"), theirs("feeheads"), theirs("academicyears"), theirs("gradingscales"), theirs("users"), theirs("roles", { key: "teacher" }), theirs("invoices"), theirs("programmes"),
  ]);
  const guardians = [{ name: "Test", phone: phone(), relation: "mother" }];
  const person = { name: "Test", dob: "2015-01-01", gender: "female", guardians };
  const exam = { name: uid("exam"), kind: "periodic", startDate: DAY, endDate: DAY, year: w.year, sections: [w.a], scale: w.scale };
  const refs: [string, string, unknown][] = [
    ["GET", `/academics/setup?year=${year}`, null], ["GET", `/attendance/sheet?section=${section}`, null], ["GET", `/timetable?section=${section}`, null], ["GET", `/promotion?section=${section}`, null], ["GET", `/fees/setup?year=${year}`, null],
    ["POST", "/academics/levels", { programme, name: "X", order: 1 }], ["POST", "/academics/sections", { level, name: "X" }], ["POST", "/academics/sections", { level: w.level, year, name: "X" }], ["PATCH", `/academics/sections/${w.a}`, { classTeacher: staff }],
    ["POST", "/academics/subjects", { level, name: "X" }], ["PUT", "/academics/assignments", { section, subject, teacher: staff }], ["PUT", "/academics/assignments", { section: w.a, subject: w.maths, teacher: staff }],
    ["POST", "/enquiries", { studentName: "X", guardianName: "Y", phone: phone(), level }], ["POST", "/enquiries", { studentName: "X", guardianName: "Y", phone: phone(), assignedTo: user }], ["POST", "/students", { ...person, section }],
    ["PATCH", `/students/${w.pupils[0]}/enrolment`, { section }], ["PATCH", `/students/${w.pupils[0]}/enrolment`, { electives: [subject] }], ["PUT", "/timetable/entry", { section: w.a, weekday: 1, period: 1, subject: w.maths, teacher: staff }],
    ["PUT", "/attendance/sheet", { section, date: DAY, period: 1, version: null, clientKey: uid(), exceptions: [] }], ["PUT", "/staff-attendance", { date: DAY, version: null, rows: [{ staff, status: "present" }] }],
    ["POST", "/leaves/staff", { staff, type: "casual", from: DAY, to: DAY, reason: "Test" }], ["POST", "/homework", { sections: [section], subject, title: "X", dueOn: DAY, clientKey: uid() }],
    ["POST", "/exams", { ...exam, sections: [section] }], ["POST", "/exams", { ...exam, scale }], ["POST", "/exams", { ...exam, year }],
    ["POST", "/fees/invoices", { student, title: "X", dueDate: DAY, lines: [{ head: w.head, amountPaise: 100 }], idempotencyKey: uid() }], ["POST", "/fees/invoices", { student: w.pupils[0], title: "X", dueDate: DAY, lines: [{ head, amountPaise: 100 }], idempotencyKey: uid() }],
    ["POST", "/fees/structures", { name: uid(), levels: [level], installments: [{ name: "X", dueDate: DAY, lines: [{ head: w.head, amountPaise: 100 }] }] }], ["POST", "/fees/concessions", { student, kind: "percent", percent: 10, reason: "X" }],
    ["POST", "/receipts", { student, amountPaise: 100, mode: "cash", idempotencyKey: uid() }], ["POST", "/receipts", { student: w.pupils[0], invoices: [invoice], amountPaise: 100, mode: "cash", idempotencyKey: uid() }],
    ["POST", "/claims", { student, amountPaise: 100, utr: "998877665544" }], ["POST", "/fees/reminders", { students: [student] }], ["POST", "/notices", { title: "X", body: "Y", audience: "sections", sections: [section], clientKey: uid("notice") }],
    ["POST", "/library/issues", { book: w.book, borrowerKind: "student", borrower: student }], ["POST", "/library/issues", { book: w.book, borrowerKind: "staff", borrower: staff }], ["POST", "/certificates", { student, kind: "bonafide" }],
    ["POST", "/promotion", { fromSection: section, on: DAY, rows: [{ student, action: "complete" }] }], ["POST", "/users", { name: "X", phone: phone(), password: uid("password"), role }],
  ];
  await each(refs, async ([method, path, value]) => refused(`other organisation in the request: ${method} ${path.replace(/[a-f\d]{24}/g, ":id")} ${Object.keys(value ?? {}).join(",")}`, await admin(method, path, value), 400, 404));
  same("the other organisation's records did not change", (await snapshot(college)) === before, true);

  // Nothing of theirs in any plain list
  const [theirIds] = [new Set<string>()];
  for (const { name } of await mongoose.connection.db!.listCollections().toArray()) for (const id of await rows(name).distinct("_id", { org: college })) theirIds.add(String(id));
  await each(ENDPOINTS.filter((e) => e.method === "GET" && !e.path.includes(":id")), async (e) => {
    const r = await admin("GET", `${e.path}?limit=100`);
    const leaked = (JSON.stringify(r.data ?? "").match(/[a-f\d]{24}/g) ?? []).find((id) => theirIds.has(id));
    check(`${e.path} shows nothing of the other organisation`, !leaked, leaked);
  });
  check("the school has its own records", (await rows("students").countDocuments({ org: school })) > 0);
}

// ── Test class ──────────────────────────────────────────────

interface World {
  year: string; nextYear: string; level: string; nextLevel: string; a: string; b: string; p: string; next: string; maths: string; science: string; scale: string; head: string; exempt: string; book: string;
  teachers: string[]; pupils: string[]; movers: string[];
}

const newPupil = (section: string, more: object = {}) => ({ name: `Test Pupil ${TAG} ${++seq}`, dob: "2012-05-06", gender: "female", admittedOn: addDays(DAY, -200), section, guardians: [{ name: "Test Parent", phone: phone(), relation: "mother" }], ...more });

async function build(admin: Call): Promise<World> {
  await must(admin, "PATCH", "/institution", { lateFee: { kind: "per_day", amountPaise: 2000, graceDays: 5, capPaise: 50000 } });
  const setup = await must(admin, "GET", "/academics/setup");
  const start = Number(setup.activeYear.startDate.slice(0, 4)) + 1;
  const nextYear = setup.years.find((y: Json) => y.startDate > setup.activeYear.startDate && y.status === "planned") ?? (await must(admin, "POST", "/academics/years", { name: `${start}-${String(start + 1).slice(2)}`, startDate: `${start}-04-01`, endDate: `${start + 1}-03-31` }));
  const programme = await must(admin, "POST", "/academics/programmes", { name: `Test ${TAG}`, code: `T${TAG}`, order: 90 });
  const level = await must(admin, "POST", "/academics/levels", { programme: programme._id, name: `T1 ${TAG}`, order: 1 });
  const nextLevel = await must(admin, "POST", "/academics/levels", { programme: programme._id, name: `T2 ${TAG}`, order: 2, isFinal: true });
  const section = (name: string, more = {}) => must(admin, "POST", "/academics/sections", { level: level._id, name, ...more }).then((s) => s._id);
  const [a, b, p, next] = await Promise.all([section("A"), section("B"), section("P"), section("N", { level: nextLevel._id, year: nextYear._id })]);
  const subject = (name: string) => must(admin, "POST", "/academics/subjects", { level: level._id, name }).then((s) => s._id);
  const [maths, science] = await Promise.all([subject("Maths"), subject("Science")]);
  const scale = await must(admin, "POST", "/academics/scales", {
    name: `Scale ${TAG}`, passPercent: 33,
    bands: [["A1", 91, 10], ["A2", 81, 9], ["B1", 71, 8], ["D", 33, 4], ["E", 0, 0]].map(([grade, minPercent, point]) => ({ grade, minPercent, point })),
  });
  const [head, exempt, book] = await Promise.all([
    must(admin, "POST", "/fees/heads", { name: `Annual ${TAG}` }),
    must(admin, "POST", "/fees/heads", { name: `Tuition ${TAG}`, rteExempt: true }),
    must(admin, "POST", "/library/books", { title: `Test book ${TAG}`, copies: 1 }),
  ]);
  const teachers: string[] = [];
  for (const name of ["Test Teacher One", "Test Teacher Two"]) teachers.push((await must(admin, "POST", "/staff", { name, phone: phone(), kind: "teaching", designation: "Teacher" }))._id);
  const [pupils, movers] = await Promise.all([
    times(12, async (i) => (await must(admin, "POST", "/students", newPupil(a, { rollNo: i + 1, ...(i === 9 && { feeCategory: "rte" }) })))._id),
    times(3, async () => (await must(admin, "POST", "/students", newPupil(p)))._id),
  ]);
  return { year: setup.activeYear._id, nextYear: nextYear._id, level: level._id, nextLevel: nextLevel._id, a, b, p, next, maths, science, scale: scale._id, head: head._id, exempt: exempt._id, book: book._id, teachers, pupils, movers };
}

// ── Money ───────────────────────────────────────────────────

async function money(as: Record<RoleKey, Call>, org: Types.ObjectId, w: World) {
  const desk = as.accounts;
  const bill = async (student: string, amountPaise: number, dueIn: number) => (await must(desk, "POST", "/fees/invoices", { student, title: `Test bill ${dueIn}`, dueDate: addDays(DAY, dueIn), lines: [{ head: w.head, amountPaise }], idempotencyKey: uid() })) as Json;
  const pay = (student: string, amountPaise: unknown, more: object = {}) => desk("POST", "/receipts", { student, amountPaise, mode: "cash", idempotencyKey: uid(), ...more });
  const owes = async (student: string, asOf = DAY) => (await must(desk, "GET", `/fees/account/${student}?asOf=${asOf}`)).balancePaise as number;
  const [late, twice, race, many, claimer, waiver, wrong, whole] = w.pupils;

  // Late fee by hand: Rs 20 a day after 5 days, at most Rs 500.
  const dues = [[-100, 50000], [-10, 10000], [-6, 2000], [-5, 0], [0, 0], [10, 0]] as const;
  const bills = [];
  for (const [dueIn, fee] of dues) {
    const item = await bill(late, 100000, dueIn);
    same(`late fee of a bill due ${-dueIn} days ago`, [item.lateFeeDuePaise, item.balancePaise], [fee, 100000 + fee]);
    bills.push(item);
  }
  same("the account adds up", await owes(late), 662000);
  same("a past date has less late fee", await owes(late, addDays(DAY, -8)), 600000 + 50000 + 0);
  const first = (await pay(late, 70000)).data;
  same("the late fee is settled before principal, oldest bill first", first.allocations.map((a: Json) => [a.invoiceNumber, a.principalPaise, a.lateFeePaise]), [[bills[0].number, 20000, 50000]]);
  same("the balance after the receipt", [first.balanceAfterPaise, await owes(late)], [592000, 592000]);
  const second = (await pay(late, 100000)).data;
  same("the next payment goes on to the next bill", second.allocations.map((a: Json) => [a.principalPaise, a.lateFeePaise]), [[80000, 0], [10000, 10000]]);
  refused("more than the balance is refused", await pay(late, 492001), 400);
  same("exactly the balance is accepted", (await pay(late, 492000)).status, 201);
  same("nothing is owed after that", await owes(late), 0);
  refused("a payment with nothing due is refused", await pay(late, 1), 400);

  // One key, one receipt
  await bill(twice, 100000, 10);
  const key = uid();
  const burst = await times(6, () => pay(twice, 40000, { idempotencyKey: key }));
  same("the same key at the same moment gives one receipt", [good(burst).length, names(burst.map((r) => r.data?._id)).size, await rows("receipts").countDocuments({ org, idempotencyKey: key })], [6, 1, 1]);
  same("and again later", [(await pay(twice, 40000, { idempotencyKey: key })).data?._id, await owes(twice)], [burst[0].data?._id, 60000]);
  refused("the same key with another amount is refused", await pay(twice, 50000, { idempotencyKey: key }), 409);

  // Cancelling
  refused("a bill with a receipt cannot be cancelled", await desk("POST", `/fees/invoices/${burst[0].data.allocations[0].invoice}/cancel`, { reason: "Test" }), 409);
  refused("cancelling needs a reason", await desk("POST", `/receipts/${burst[0].data._id}/cancel`, {}), 400);
  same("cancelling at the same moment works for everyone", good(await times(4, () => desk("POST", `/receipts/${burst[0].data._id}/cancel`, { reason: "Test" }))).length, 4);
  same("the dues come back once", await owes(twice), 100000);
  same("a cancelled receipt stays cancelled for its key", [(await pay(twice, 40000, { idempotencyKey: key })).data?.status, await owes(twice)], ["cancelled", 100000]);
  const invoice = await rows("invoices").findOne({ org, student: oid(twice) });
  same("a bill can be cancelled once its receipts are", (await desk("POST", `/fees/invoices/${invoice!._id}/cancel`, { reason: "Test" })).status, 200);
  same("a cancelled bill owes nothing", await owes(twice), 0);
  refused("a cancelled bill takes no money", await pay(twice, 100), 400);

  // Different keys at once
  await bill(race, 100000, 10);
  const two = await times(2, () => pay(race, 60000));
  same("two payments cannot overpay a bill", [good(two).length, await owes(race)], [1, 40000]);
  await bill(many, 50000, -20);
  await bill(many, 50000, 10);
  const total = await owes(many);
  same("a bill 20 days late", total, 130000);
  const crowd = await times(12, () => pay(many, 20000));
  same("many payments at once never lose or double money", await owes(many), total - 20000 * good(crowd).length);
  check("refusals under load are readable", crowd.every((r) => r.status === 201 || r.status === 409 || r.status === 400), crowd.map((r) => r.status));
  const [paying, stopping] = await Promise.all([pay(many, 20000), desk("POST", `/receipts/${good(crowd)[0].data._id}/cancel`, { reason: "Test" })]);
  same("paying while another receipt is cancelled", await owes(many), total - 20000 * (good(crowd).length - (stopping.status === 200 ? 1 : 0) + (paying.status === 201 ? 1 : 0)));

  // UPI
  await bill(claimer, 100000, 10);
  const utr = `T${TAG}${++seq}`.toUpperCase();
  const claim = await must(as.admin, "POST", "/claims", { student: claimer, amountPaise: 30000, utr, paidOn: DAY });
  refused("the same UTR cannot be sent twice", await as.admin("POST", "/claims", { student: claimer, amountPaise: 30000, utr: utr.toLowerCase(), paidOn: DAY }), 409);
  same("a claim alone does not change the balance", await owes(claimer), 100000);
  same("confirming at the same moment works for everyone", good(await times(4, () => desk("POST", `/claims/${claim._id}/decide`, { status: "confirmed" }))).length, 4);
  same("confirming makes one receipt", [await rows("receipts").countDocuments({ org, reference: utr, status: "posted" }), await owes(claimer)], [1, 70000]);
  refused("a confirmed claim cannot be rejected", await desk("POST", `/claims/${claim._id}/decide`, { status: "rejected", reason: "Test" }), 409);
  refused("the UTR cannot be used on a desk receipt", await pay(claimer, 1000, { mode: "upi", reference: utr }), 409);
  refused("a confirmed UTR cannot be claimed again", await as.admin("POST", "/claims", { student: claimer, amountPaise: 30000, utr, paidOn: DAY }), 409);
  const big = await must(as.admin, "POST", "/claims", { student: claimer, amountPaise: 70001, utr: `${utr}B`, paidOn: DAY });
  refused("a claim above the balance cannot be confirmed", await desk("POST", `/claims/${big._id}/decide`, { status: "confirmed" }), 400);
  same("it goes back to waiting", (await rows("paymentclaims").findOne({ _id: oid(big._id) }))?.status, "submitted");
  refused("rejecting needs a reason", await desk("POST", `/claims/${big._id}/decide`, { status: "rejected" }), 400);
  same("a claim can be rejected", (await desk("POST", `/claims/${big._id}/decide`, { status: "rejected", reason: "Test" })).status, 200);
  same("a rejected UTR can be sent again", (await as.admin("POST", "/claims", { student: claimer, amountPaise: 100, utr: `${utr}B`, paidOn: DAY })).status, 201);
  const pair = await times(2, () => pay(claimer, 1000, { mode: "upi", reference: `${utr}C` }));
  same("one UPI reference at the same moment gives one receipt", [good(pair).length, await owes(claimer)], [1, 69000]);

  // Waiving
  const fined = await bill(waiver, 100000, -10);
  const waive = (amountPaise: unknown) => desk("POST", `/fees/invoices/${fined._id}/waive`, { amountPaise, reason: "Test" });
  refused("more than the late fee cannot be waived", await waive(10001), 400);
  const waived = await times(3, () => waive(6000));
  same("waiving at the same moment never goes past the late fee", [good(waived).length, await owes(waiver)], [1, 104000]);
  const [, waiverPay] = await Promise.all([waive(4000), pay(waiver, 104000)]);
  const after = await rows("invoices").findOne({ _id: oid(fined._id) });
  check("waiving while paying never takes the fee twice", after!.lateFeeWaivedPaise + after!.lateFeePaidPaise <= 10000, [after!.lateFeeWaivedPaise, after!.lateFeePaidPaise, waiverPay.status]);

  // Amounts that are not amounts
  const plain = await bill(wrong, 100000, 10);
  await each([-1, 0, 1.5, 1e15, 1e21, "abc", "", " ", null, {}, { $gt: 0 }, [100], true, "nothing"], async (given) => {
    const value = given === "nothing" ? undefined : given;
    const label = value === undefined ? "nothing" : JSON.stringify(value);
    refused(`amount ${label} on a receipt`, await pay(wrong, value), 400);
    refused(`amount ${label} on a bill`, await desk("POST", "/fees/invoices", { student: wrong, title: "Test", dueDate: DAY, lines: [{ head: w.head, amountPaise: value }], idempotencyKey: uid() }), 400);
    refused(`amount ${label} on a claim`, await as.admin("POST", "/claims", { student: wrong, amountPaise: value, utr: `${utr}Z`, paidOn: DAY }), 400);
    refused(`amount ${label} waived`, await desk("POST", `/fees/invoices/${plain._id}/waive`, { amountPaise: value, reason: "Test" }), 400);
  });
  for (const [name, more] of Object.entries({ "a future payment date": { paidOn: addDays(DAY, 1) }, "a payment date over 30 days ago": { paidOn: addDays(DAY, -31) }, "an unknown mode": { mode: "gold" }, "a cheque without a reference": { mode: "cheque" }, "a missing key": { idempotencyKey: undefined }, "a claim key": { idempotencyKey: `claim:${big._id}` } }))
    refused(`${name} is refused`, await pay(wrong, 100, more), 400);
  refused("a due date far outside any school year", await desk("POST", "/fees/invoices", { student: wrong, title: "Test", dueDate: "9999-12-31", lines: [{ head: w.head, amountPaise: 100 }], idempotencyKey: uid() }), 400);
  same("none of that changed the balance", await owes(wrong), 100000);

  await concessions(as, org, w, whole);
}

async function concessions(as: Record<RoleKey, Call>, org: Types.ObjectId, w: World, student: string) {
  const desk = as.accounts;
  const [, , , , , , , , free, rte, rider] = w.pupils;
  const give = (who: string, value: object) => must(desk, "POST", "/fees/concessions", { student: who, reason: "Test", ...value });
  await give(student, { head: w.exempt, kind: "percent", percent: 33.33 });
  await give(student, { kind: "percent", percent: 10 });
  await give(student, { kind: "amount", amountPaise: 700000 });
  await give(free, { kind: "percent", percent: 100 });
  await give(rider, { kind: "percent", percent: 50 });
  for (const percent of [0, -5, 101, "x", null]) refused(`a concession of ${percent} percent`, await desk("POST", "/fees/concessions", { student, reason: "Test", kind: "percent", percent }), 400);
  const route = await must(as.admin, "POST", "/transport/routes", { name: `Route ${TAG}`, stops: [{ name: "Gate", monthlyFeePaise: 120000 }] });
  await must(as.admin, "PUT", `/students/${rider}/transport`, { route: route._id, stop: route.stops[0]._id });

  const structure = await must(desk, "POST", "/fees/structures", { name: `Fees ${TAG}`, levels: [w.level], installments: [{ name: "Term 1", dueDate: addDays(DAY, 20), transportMonths: 3, lines: [{ head: w.exempt, amountPaise: 1000001 }, { head: w.head, amountPaise: 500000 }] }] });
  const generate = () => must(desk, "POST", `/fees/structures/${structure._id}/generate`, { installment: structure.installments[0]._id });
  const enrolled = await rows("enrolments").countDocuments({ org, section: { $in: [w.a, w.b, w.p].map(oid) }, status: "active" });
  const runs = await times(2, generate);
  same("billing twice at the same moment bills everyone once", [runs[0].created + runs[1].created, await rows("invoices").countDocuments({ org, structure: oid(structure._id) })], [enrolled - 1, enrolled - 1]);
  const again = await generate();
  same("billing again bills nobody", [again.created, again.alreadyBilled, again.skipped], [0, enrolled - 1, 1]);
  const billed = async (who: string) => {
    const i = await rows("invoices").findOne({ org, structure: oid(structure._id), student: oid(who) });
    return i && [i.grossPaise, i.concessionPaise, i.netPaise, i.lines.map((l: Json) => [l.amountPaise, l.concessionPaise])];
  };
  // 33.33% of 1000001 is 333300, 10% is 100000 and 50000; the fixed 700000 takes the 566701 left on tuition, then 133299 of annual.
  same("three concessions on one bill", await billed(student), [1500001, 1183300, 316701, [[1000001, 1000001], [500000, 183299]]]);
  same("a full concession makes no bill", await billed(free), null);
  same("an RTE student is not billed the exempt head", await billed(rte), [500000, 0, 500000, [[500000, 0]]]);
  same("transport is never reduced", await billed(rider), [1860001, 750001, 1110000, [[1000001, 500001], [500000, 250000], [360000, 0]]]);
  refused("amounts of a billed structure are fixed", await desk("PATCH", `/fees/structures/${structure._id}`, { installments: [{ name: "Term 1", dueDate: DAY, lines: [{ head: w.head, amountPaise: 1 }] }] }), 409);
}

/** Every bill, receipt and report in the organisation has to tell the same story. */
async function ledgers(who: string, call: Call, org: Types.ObjectId) {
  const [invoices, receipts, institution] = await Promise.all([rows("invoices").find({ org }).toArray(), rows("receipts").find({ org }).toArray(), rows("institutions").findOne({ org })]);
  const posted = receipts.filter((r) => r.status === "posted");
  const paid = new Map<string, [number, number, number]>();
  for (const r of posted)
    for (const a of r.allocations) {
      const row = paid.get(String(a.invoice)) ?? [0, 0, 0];
      paid.set(String(a.invoice), [row[0] + a.principalPaise, row[1] + a.lateFeePaise, row[2] + 1]);
    }
  const off = invoices.filter((i) => JSON.stringify([i.paidPaise, i.lateFeePaidPaise, i.receiptIds.length]) !== JSON.stringify(paid.get(String(i._id)) ?? [0, 0, 0]));
  same(`${who}: every bill matches its receipts`, off.map((i) => i.number), []);
  same(`${who}: every bill adds up`, invoices.filter((i) => i.netPaise !== i.grossPaise - i.concessionPaise || i.grossPaise !== i.lines.reduce((s: number, l: Json) => s + l.amountPaise, 0) || i.concessionPaise !== i.lines.reduce((s: number, l: Json) => s + l.concessionPaise, 0) || i.paidPaise > i.netPaise || i.paidPaise < 0).length, 0);
  same(`${who}: every receipt is fully allocated`, posted.filter((r) => r.amountPaise !== r.allocations.reduce((s: number, a: Json) => s + a.principalPaise + a.lateFeePaise, 0)).length, 0);
  same(`${who}: receipt numbers are unique`, names(posted.map((r) => r.number)).size, posted.length);
  same(`${who}: no receipt is stuck`, receipts.filter((r) => r.status === "processing").length, 0);

  const { kind, amountPaise, graceDays, capPaise } = institution!.lateFee;
  const lateFee = (i: Json) => {
    const days = Math.round((Date.parse(DAY) - Date.parse(i.dueDate)) / 86_400_000) - graceDays;
    if (days <= 0 || i.paidPaise >= i.netPaise || kind === "none") return 0;
    const fee = kind === "flat" ? amountPaise : amountPaise * days;
    return Math.max(0, (capPaise ? Math.min(fee, capPaise) : fee) - i.lateFeeWaivedPaise - i.lateFeePaidPaise);
  };
  const open = invoices.filter((i) => i.state === "open");
  const billed = open.reduce((s, i) => s + i.netPaise, 0);
  const principal = posted.flatMap((r) => r.allocations).reduce((s: number, a: Json) => s + a.principalPaise, 0);
  const outstanding = billed - principal + open.reduce((s, i) => s + lateFee(i), 0);
  const [home, dues, collection, list] = await Promise.all([must(call, "GET", "/home/accounts"), must(call, "GET", "/reports/dues"), must(call, "GET", `/reports/collection?from=${addDays(DAY, -366)}&to=${DAY}`), must(call, "GET", "/fees/dues?limit=100")]);
  same(`${who}: billed minus received is what is outstanding`, [home.outstandingPaise, dues.outstandingPaise], [outstanding, outstanding]);
  same(`${who}: dues by class and by age add up`, [dues.bySection.reduce((s: number, x: Json) => s + x.balancePaise, 0), dues.ageing.reduce((s: number, x: Json) => s + x.amountPaise, 0)], [outstanding, outstanding]);
  const inYear = posted.filter((r) => r.paidOn >= addDays(DAY, -366)).reduce((s, r) => s + r.amountPaise, 0);
  same(`${who}: the collection report adds up`, [collection.totalPaise, collection.principalPaise + collection.lateFeePaise, collection.byMode.reduce((s: number, m: Json) => s + m.amountPaise, 0), collection.byDay.reduce((s: number, d: Json) => s + d.amountPaise, 0)], [inYear, inYear, inYear, inYear]);
  await each((list.items as Json[]).slice(0, 25), async (row) => {
    const mine = open.filter((i) => String(i.student) === row.student._id).reduce((s, i) => s + i.netPaise - i.paidPaise + lateFee(i), 0);
    same(`${who}: ledger of ${row.student.admissionNo}`, [row.balancePaise, (await must(call, "GET", `/fees/account/${row.student._id}`)).balancePaise], [mine, mine]);
  });
}

// ── Attendance ──────────────────────────────────────────────

/** The nth open day before today for a section. */
async function openDay(admin: Call, section: string, back: number): Promise<string> {
  for (let day = addDays(DAY, -1), left = -back; ; day = addDays(day, -1)) if (!(await must(admin, "GET", `/attendance/sheet?section=${section}&date=${day}`)).closedReason && --left <= 0) return day;
}

async function attendance(admin: Call, org: Types.ObjectId, w: World) {
  const [date, other] = [await openDay(admin, w.a, -1), await openDay(admin, w.a, -2)];
  const save = (more: object) => admin("PUT", "/attendance/sheet", { section: w.a, date, period: 0, version: null, clientKey: uid(), exceptions: [], ...more });
  const key = uid();
  const absent = [{ student: w.pupils[0], status: "absent" }];
  const first = await save({ clientKey: key, exceptions: absent });
  same("the first save fills in everyone else as present", [first.status, first.data?.version, first.data?.counts, first.data?.alerted], [200, 1, { present: 11, absent: 1, late: 0, leave: 0, total: 12 }, 1]);
  const again = await times(3, () => save({ clientKey: key, exceptions: absent }));
  same("the same save again changes nothing", again.map((r) => [r.status, r.data?.version, r.data?.alerted]), again.map(() => [200, 1, 0]));
  refused("a first save over a saved sheet", await save({}), 409);
  same("a save on the latest version", (await save({ version: 1, exceptions: absent })).data?.version, 2);
  refused("a save on an old version", await save({ version: 1 }), 409);
  const race = await times(4, () => save({ version: 2, exceptions: absent }));
  same("of four saves at once one wins", [good(race).length, race.filter((r) => r.status === 409).length], [1, 3]);
  const fresh = await times(4, () => save({ date: other }));
  same("of four first saves at once one wins", [good(fresh).length, await rows("attendancesessions").countDocuments({ org, section: oid(w.a), date: other })], [1, 1]);

  refused("a future date", await save({ date: addDays(DAY, 1) }), 400);
  const sunday = addDays(DAY, -(weekday(DAY) || 7));
  refused("a weekly off", await save({ date: sunday }), 400);
  const holiday = await must(admin, "POST", "/calendar", { title: `Holiday ${TAG}`, kind: "holiday", from: other, to: other });
  const closed = await save({ date: other, version: 1 });
  check("a holiday, by name", closed.status === 400 && closed.message.includes(`Holiday ${TAG}`), closed.message);
  await must(admin, "DELETE", `/calendar/${holiday._id}`);
  refused("a student of another section", await save({ version: 3, exceptions: [{ student: w.movers[0], status: "absent" }] }), 409);
  refused("an unknown status", await save({ version: 3, exceptions: [{ student: w.pupils[0], status: "asleep" }] }), 400);
  refused("an operator as the status", await save({ version: 3, exceptions: [{ student: w.pupils[0], status: { $ne: 1 } }] }), 400);
  refused("a missing save key", await save({ version: 3, clientKey: "" }), 400);
  same("none of that changed the sheet", (await must(admin, "GET", `/attendance/sheet?section=${w.a}&date=${date}`)).version, 3);
  const report = await must(admin, "GET", `/attendance/student/${w.pupils[0]}?from=${other}&to=${date}`);
  same("one of two days is 50 percent", [report.counts.total, report.percent], [2, 50]);

  const staffDay = async () => (await must(admin, "GET", `/staff-attendance?date=${date}`)).version;
  const version = await staffDay();
  const both = await times(2, () => admin("PUT", "/staff-attendance", { date, version, rows: [{ staff: w.teachers[0], status: "present" }] }));
  same("two staff registers at once, one wins", both.map((r) => r.status).sort(), [200, 409]);
  refused("a future staff register", await admin("PUT", "/staff-attendance", { date: addDays(DAY, 1), version: null, rows: [] }), 400);

  for (const body of [{ from: "9999-12-30", to: "9999-12-31" }, { from: "0001-01-01", to: "0001-01-02" }, { from: DAY, to: addDays(DAY, -1) }]) refused(`leave from ${body.from} to ${body.to}`, await admin("POST", "/leaves/staff", { staff: w.teachers[0], type: "casual", reason: "Test", ...body }), 400);
  const leave = { staff: w.teachers[0], type: "casual", from: addDays(DAY, 7), to: addDays(DAY, 9), reason: "Test" };
  same("the same leave twice at once is saved once", good(await times(3, () => admin("POST", "/leaves/staff", leave))).length, 1);
}

// ── Exams ───────────────────────────────────────────────────

async function exams(admin: Call, org: Types.ObjectId, w: World) {
  const make = (more: object = {}) => must(admin, "POST", "/exams", { name: uid("Exam"), kind: "periodic", startDate: DAY, endDate: DAY, sections: [w.a], scale: w.scale, defaultMaxTheory: 80, defaultMaxInternal: 20, ...more });
  const exam = await make();
  same("one paper per subject", exam.items.length, 2);
  const paperOf = (e: Json, subject: string) => e.items.find((p: Json) => p.subject._id === subject)._id as string;
  const [maths, science] = [paperOf(exam, w.maths), paperOf(exam, w.science)];
  const put = (paper: string, list: Json[], submit = false) => admin("PUT", `/marks/papers/${paper}`, { rows: list, submit });
  const mark = (i: number, theory: unknown, internal: unknown = 0, state: unknown = "scored") => ({ student: w.pupils[i], state, theory, internal });
  const status = (e: Json, value: string) => admin("POST", `/exams/${e._id}/status`, { status: value });

  refused("marks while the exam is a draft", await put(maths, [mark(0, 10)]), 409);
  refused("a draft cannot be published", await status(exam, "published"), 409);
  same("marks entry opens", (await status(exam, "marks_open")).status, 200);
  for (const value of [80.5, 81, -1, 0.3, "x", 1e9, {}, [5], true]) refused(`${JSON.stringify(value)} out of 80`, await put(maths, [mark(0, value)]), 400);
  const over = await put(maths, [mark(0, 80, 20.5)]);
  check("above the internal maximum, by name", over.status === 400 && /Test Pupil \w+ \d+ are above the maximum of 20/.test(over.message), over.message);
  refused("a student who is not in the class", await put(maths, [{ student: w.movers[0], state: "scored", theory: 1, internal: 1 }]), 400);
  refused("submitting with students missing", await put(maths, [mark(0, 10)], true), 409);

  // 91, 90.5, 81, 80.5, 33, 32.5 and 0 out of 100, one absent, one exempt, the rest 50.
  const scores: [unknown, unknown, string?][] = [[71, 20], [70.5, 20], [61, 20], [60.5, 20], [33, 0], [32.5, 0], [0, 0], [10, 10, "absent"], [10, 10, "exempt"], [50, 0], [50, 0], [80, 20]];
  const sheet = await put(maths, scores.map(([t, i, state], n) => mark(n, t, i, state)), true);
  same("the paper is submitted", [sheet.status, sheet.data?.canEdit], [200, false]);
  same("absent and exempt keep no numbers", sheet.data?.rows.slice(7, 9).map((r: Json) => [r.state, r.theory, r.internal]), [["absent", null, null], ["exempt", null, null]]);
  refused("a submitted paper is locked", await put(maths, [mark(0, 1)]), 409);
  const early = await status(exam, "published");
  check("publishing names the open papers", early.status === 409 && early.message.includes("Science"), early.message);
  same("the other paper is submitted", (await put(science, scores.map((_, n) => mark(n, 40, 10)), true)).status, 200);
  same("publishing twice at once works", (await times(2, () => status(exam, "published"))).map((r) => r.status), [200, 200]);
  refused("marks after publishing", await put(maths, [mark(0, 1)]), 409);
  refused("reopening a paper of a published exam", await admin("PATCH", `/exams/${exam._id}/papers/${maths}`, { status: "open" }), 409);

  const cards = await rows("reportcards").find({ org, exam: oid(exam._id) }).toArray();
  const line = (n: number, subject = "Maths") => cards.find((c) => String(c.student) === w.pupils[n])!.lines.find((l: Json) => l.subject === subject);
  same("one card per student", cards.length, 12);
  same("grades at the boundaries", scores.map((_, n) => [line(n).percent, line(n).grade, line(n).passed]), [[91, "A1", true], [90.5, "A2", true], [81, "A2", true], [80.5, "B1", true], [33, "D", true], [32.5, "E", false], [0, "E", false], [0, "E", false], [null, "", true], [50, "D", true], [50, "D", true], [100, "A1", true]]);
  const totals = (n: number) => { const c = cards.find((x) => String(x.student) === w.pupils[n])!; return [c.obtained, c.max, c.percent, c.result]; };
  same("card totals: scored, absent, exempt", [totals(0), totals(7), totals(8)], [[141, 200, 70.5, "pass"], [50, 200, 25, "needs_improvement"], [50, 100, 50, "pass"]]);

  // Weights: 40% of the first exam and 60% of this one, passing theory and internal on their own.
  refused("weights that do not make 100", await admin("POST", "/exams", { name: uid("Exam"), kind: "annual", startDate: DAY, endDate: DAY, sections: [w.a], scale: w.scale, components: [{ exam: exam._id, weight: 40 }], ownWeight: 50 }), 400);
  const final = await make({ kind: "annual", passSeparately: true, components: [{ exam: exam._id, weight: 40 }], ownWeight: 60 });
  await status(final, "marks_open");
  for (const subject of [w.maths, w.science]) await put(paperOf(final, subject), scores.map((_, n) => mark(n, n === 1 ? 80 : 40, n === 1 ? 6 : 10)), true);
  same("the final exam is published", (await status(final, "published")).status, 200);
  const last = await rows("reportcards").find({ org, exam: oid(final._id) }).toArray();
  const weighed = (n: number) => { const l = last.find((c) => String(c.student) === w.pupils[n])!.lines.find((x: Json) => x.subject === "Maths"); return [l.percent, l.grade, l.passed]; };
  // 91 x .4 + 50 x .6 = 66.4; 90.5 x .4 + 86 x .6 = 87.8 but 6 of 20 fails; absent counts 0; exempt drops out.
  same("weighted results", [0, 1, 7, 8].map(weighed), [[66.4, "D", true], [87.8, "A2", false], [30, "E", false], [50, "D", true]]);
}

/** SGPA and CGPA worked out again from the stored lines. */
async function collegeResults(admin: Call, org: Types.ObjectId) {
  const cards = await rows("reportcards").find({ org }).toArray();
  const wrong = cards.filter((c) => {
    const lines = c.lines.filter((l: Json) => l.state !== "exempt" && l.credits > 0);
    const credits = lines.reduce((s: number, l: Json) => s + l.credits, 0);
    const sgpa = lines.reduce((s: number, l: Json) => s + l.credits * (l.passed ? l.point : 0), 0) / credits;
    return Math.abs(sgpa - c.sgpa) > 0.00501;
  });
  same("college SGPA", [cards.length > 0, wrong.length], [true, 0]);
  const day = (await rows("attendancesessions").findOne({ org }))!;
  refused("a period without a lesson has no sheet", await admin("GET", `/attendance/sheet?section=${day.section}&date=${day.date}&period=29`), 400);
  refused("a stale period sheet", await admin("PUT", "/attendance/sheet", { section: day.section, date: day.date, period: day.period, version: null, clientKey: uid(), exceptions: [] }), 409);
}

// ── Timetable, library, admission, promotion ────────────────

async function desk(admin: Call, org: Types.ObjectId, w: World) {
  const [one, two] = w.teachers;
  const place = (section: string, teacher: string, subject: string, more: object = {}) => admin("PUT", "/timetable/entry", { section, weekday: 1, period: 1, subject, teacher, room: "", ...more });
  const room = `Room ${TAG}`;
  same("a lesson is placed", (await place(w.a, one, w.maths, { room })).status, 200);
  same("the same lesson again is an update", (await place(w.a, one, w.maths, { room })).status, 200);
  const clash = await place(w.b, one, w.maths);
  check("a teacher clash, by name", clash.status === 409 && clash.message.includes("Test Teacher One already teaches"), clash.message);
  const taken = await place(w.b, two, w.maths, { room });
  check("a room clash, by name", taken.status === 409 && taken.message.includes(room), taken.message);
  refused("a subject that belongs to another teacher", await place(w.a, two, w.maths, { period: 2 }), 409);
  refused("a lesson on Sunday", await place(w.a, one, w.maths, { weekday: 7 }), 400);
  const bell = (await must(admin, "GET", "/institution")).periods.find((p: Json) => p.isBreak);
  refused("a lesson in the break", await place(w.a, one, w.maths, { period: bell.no }), 400);
  const race = await Promise.all([place(w.a, one, w.maths, { weekday: 2 }), place(w.b, one, w.maths, { weekday: 2 })]);
  same("one teacher in two rooms at once", race.map((r) => r.status).sort(), [200, 409]);

  // Library
  const stock = async (id: string) => { const b = await rows("books").findOne({ _id: oid(id) }); return [b!.copies, b!.available]; };
  const issue = (book: string, borrower: string) => admin("POST", "/library/issues", { book, borrowerKind: "student", borrower });
  const wanted = await times(4, (i) => issue(w.book, w.pupils[i]));
  same("one copy goes to one reader", [good(wanted).length, wanted.filter((r) => r.status === 409).length, await stock(w.book)], [1, 3, [1, 0]]);
  const loan = good(wanted)[0].data._id;
  refused("copies cannot go below those on loan", await admin("PATCH", `/library/books/${w.book}`, { copies: 0 }), 409);
  same("a double return adds one copy", [good(await times(4, () => admin("POST", `/library/issues/${loan}/return`, { status: "returned" }))).length, await stock(w.book)], [4, [1, 1]]);
  const pair = await must(admin, "POST", "/library/books", { title: `Pair ${TAG}`, copies: 2 });
  same("a reader cannot take two copies", [good(await times(3, () => issue(pair._id, w.pupils[0]))).length, await stock(pair._id)], [1, [2, 1]]);

  // Admission
  const count = (name: string) => rows("students").countDocuments({ org, name });
  const enquiry = await must(admin, "POST", "/enquiries", { studentName: "Test", guardianName: "Test", phone: phone() });
  const form = newPupil(w.b, { enquiry: enquiry._id });
  const admitted = await times(3, () => admin("POST", "/students", form));
  same("one enquiry admits one student", [good(admitted).length, names(admitted.map((r) => r.data?._id)).size, await count(form.name), await rows("enrolments").countDocuments({ org, student: oid(admitted[0].data._id) })], [3, 1, 1, 1]);
  const walkIn = newPupil(w.b);
  same("a walk-in is admitted", (await admin("POST", "/students", walkIn)).status, 201);
  refused("the same walk-in again", await admin("POST", "/students", walkIn), 409);
  const hasty = newPupil(w.b);
  await times(3, () => admin("POST", "/students", hasty));
  same("pressing Admit three times makes one student", await count(hasty.name), 1);
  // A corrected record gives its key back, so a twin typed under the wrong name first can still be admitted.
  const twin = await rows("students").findOne({ org, name: hasty.name });
  await must(admin, "PATCH", `/students/${twin!._id}`, { name: `${hasty.name} Corrected` });
  const second = [await admin("POST", "/students", hasty), await admin("POST", "/students", hasty)];
  same("a twin can be admitted after the first name is corrected", [good(second).length >= 1, await count(hasty.name)], [true, 1]);
  const sibling = await must(admin, "POST", "/students", newPupil(w.b, { guardians: [{ ...walkIn.guardians[0], name: "Another Name" }] }));
  same("a known phone links the brother or sister and keeps the stored name", [sibling.siblings.length, sibling.guardians[0].name], [1, "Test Parent"]);
  refused("a roll number in use", await admin("POST", "/students", newPupil(w.a, { rollNo: 1 })), 409);
  const numbers = await rows("enrolments").distinct("rollNo", { org, section: oid(w.b), status: "active" });
  same("roll numbers are unique", numbers.length, await rows("enrolments").countDocuments({ org, section: oid(w.b), status: "active" }));

  // Promotion
  const move = (more: object = {}) => admin("POST", "/promotion", { fromSection: w.p, on: DAY, rows: w.movers.map((student) => ({ student, action: "promote", toSection: w.next })), ...more });
  refused("moving to the wrong class", await move({ rows: [{ student: w.movers[0], action: "promote", toSection: w.b }] }), 400);
  refused("completing a class that is not the last", await move({ rows: [{ student: w.movers[0], action: "complete" }] }), 400);
  refused("a student listed twice", await move({ rows: [0, 0].map(() => ({ student: w.movers[0], action: "promote", toSection: w.next })) }), 400);
  const runs = await times(2, () => move());
  same("two promotions at once move everyone once", [runs.reduce((s, r) => s + r.data.moved, 0), runs.reduce((s, r) => s + r.data.failed.length, 0)], [3, 0]);
  same("a third run moves nobody", await move().then((r) => [r.data.moved, r.data.alreadyMoved]), [0, 3]);
  const enrolments = await rows("enrolments").find({ org, student: { $in: w.movers.map(oid) } }).toArray();
  same("each student has one old and one new class", [enrolments.length, enrolments.filter((e) => e.status === "active" && String(e.section) === w.next).length, enrolments.filter((e) => e.status === "promoted").length], [6, 3, 3]);
  same("the empty section is closed", (await rows("sections").findOne({ _id: oid(w.p) }))?.status, "closed");
  const outsider = await move({ rows: [{ student: w.pupils[0], action: "promote", toSection: w.next }] });
  same("a student of another section is not moved", [outsider.data?.moved, outsider.data?.failed?.length], [0, 1]);

  // Transfer certificate
  const leaver = await must(admin, "POST", "/students", newPupil(w.b));
  const certificates = await times(3, () => admin("POST", "/certificates", { student: leaver._id, kind: "transfer" }));
  same("one transfer certificate", [good(certificates).length, names(certificates.map((r) => r.data?.number)).size], [3, 1]);
  same("the student has left", (await must(admin, "GET", `/students/${leaver._id}`)).status, "left");
}

// ── Bad input ───────────────────────────────────────────────

async function badInput(admin: Call, parent: Call) {
  const ids = ["abc", "aaaaaaaaaaaa", "%00", "[object Object]", "zzzzzzzzzzzzzzzzzzzzzzzz", "a".repeat(3000)];
  const pathJobs = ENDPOINTS.filter((e) => e.path.includes(":id") && !e.path.endsWith("/mine")).flatMap((e, i) => ({ ...e, id: ids[i % ids.length] }));
  await each(pathJobs, async ({ method, path, id }) => refused(`${method} ${path} with the id ${id.slice(0, 24)}`, await admin(method, path.replaceAll(":id", encodeURIComponent(id))), 400, 404), 24);

  const gets = ENDPOINTS.filter((e) => e.method === "GET").map((e) => e.path.replace(":id", NOBODY));
  const queries = [
    "page=1e300&limit=1e300&q=(((&search=[[[", "page=-5&limit=-5&q=%00&search=%00", "page=99999999999999999999&limit=100000&q[$ne]=x&status[$ne]=x&student[$ne]=x&section[$gt]=", "status=%7B%22$ne%22:1%7D&period=-1", "status=due&status=paid&student=a&student=b",
    "date=2026-02-30&from=x&to=y&asOf=x", "from=9999-12-31&to=9999-12-31&date=9999-12-31&asOf=9999-12-31", "section=abc&student=abc&level=abc&teacher=abc&exam=abc&year=abc&borrower=abc&role=abc&user=abc",
  ];
  await each(gets.flatMap((path) => queries.map((query) => `${path}?${query}`)), async (path) => {
    const r = await admin("GET", path);
    check(`GET ${path} is handled`, r.status < 500 && (r.status < 300 || r.message), `${r.status} ${r.message}`);
    if (r.data?.limit) check(`GET ${path} keeps the page size`, r.data.limit <= 100 && r.data.items.length <= 100);
  }, 24);

  const FIELDS = "name title code phone email type kind status level section sections subject teacher student students staff programme year fromYear order capacity startDate endDate dueDate dueOn paidOn from to on leftOn date period weekday version clientKey idempotencyKey reason amountPaise mode reference utr head lines levels installments installment percent bands passPercent scale components rows exceptions guardians route stop borrower borrowerKind book copies audience body permissions role password roleKey text gender dob studentName guardianName fromSection dataConsent".split(" ");
  const fill = (value: unknown) => Object.fromEntries(FIELDS.map((f) => [f, value]));
  const writes = ENDPOINTS.filter((e) => e.method !== "GET" && !["/org", "/institution"].includes(e.path));
  // The first three can never be right. The others may pass as plain text, for example a fee head called "x".
  const bodies: [unknown, boolean][] = [[{}, true], [fill({ $ne: null }), true], [fill([{ $gt: "" }]), true], [fill(null), false], [fill("x\u0000".repeat(50)), false], [fill(1e308), false], [fill("9999-12-31"), false]];
  await each(writes.flatMap((e) => bodies.map(([body, never]) => ({ ...e, body, never }))), async ({ method, path, body, never }) => {
    const call = path.endsWith("/mine") || path === "/leaves/student" ? parent : admin;
    const label = `${method} ${path} with ${JSON.stringify(body).slice(0, 60)}`;
    const r = await call(method, path.replaceAll(":id", NOBODY), body);
    if (never || r.status >= 300) refused(label, r, 400, 404, 409);
  }, 24);
  for (const path of ["/org", "/institution"]) for (const value of [{ $ne: null }, null, "", []]) refused(`PATCH ${path} with the name ${JSON.stringify(value)}`, await admin("PATCH", path, { name: value }), 400);
  refused("broken JSON", await admin("POST", "/students", "{\"name\":"), 400);
  refused("a very large request", await admin("POST", "/students", { name: "x".repeat(2_200_000) }), 413);
  for (const identifier of [{ $ne: null }, ["a"], "", 5]) refused(`signing in as ${JSON.stringify(identifier)}`, await send("", "POST", "/auth/login", { identifier, password: { $ne: null } }), 400, 401, 429);
  refused("a refresh with an operator", await send("", "POST", "/auth/refresh", { refreshToken: { $ne: null } }), 401);
  refused("an unknown enquiry form", await send("", "GET", "/public/enquiry/%00"), 404);
  refused("an enquiry form with an operator", await send("", "POST", "/public/enquiry/aravali-vidya-school-demo", { ...fill({ $ne: null }), consent: true }), 400);
}

// ── Run ─────────────────────────────────────────────────────

async function main() {
  const { hostname, pathname } = new URL(process.env.MONGODB_URI ?? "");
  if (!["127.0.0.1", "localhost"].includes(hostname) || !pathname.endsWith("_review")) throw new Error("The check only runs on a local database whose name ends in _review");
  if (!process.env.PORT || !process.env.DEMO_PASSWORD) throw new Error("Set PORT and DEMO_PASSWORD");
  await mongoose.connect(process.env.MONGODB_URI!);
  const start = Date.now();

  const calls = await Promise.all(ROLES.map((role) => login(`${role}@aravalischool.example`)));
  const as = Object.fromEntries(ROLES.map((role, i) => [role, calls[i]])) as Record<RoleKey, Call>;
  const collegeAdmin = await login("admin@aravalicollege.example");
  // Ids differ in every database, so this also proves the server is using the review one.
  const [school, college] = await Promise.all([as.admin, collegeAdmin].map(async (call) => oid((await must(call, "GET", "/auth/me")).org._id)));
  if ((await rows("orgs").countDocuments({ _id: { $in: [school, college] } })) !== 2) throw new Error("The server on this port uses another database");

  const w = await build(as.admin);
  await part("Row scope: families", () => familyScope(as, school));
  await part("Row scope: teachers", () => teacherScope(as, school));
  await part("Two organisations", () => isolation(as.admin, school, college, w));
  await Promise.all([
    part("Money", () => money(as, school, w)),
    part("Attendance", () => attendance(as.admin, school, w)),
    part("Exams and marks", () => exams(as.admin, school, w)),
    part("College results and period attendance", () => collegeResults(collegeAdmin, college)),
  ]);
  await Promise.all([
    part("Timetable, library, admission, promotion", () => desk(as.admin, school, w)),
    part("Role access", () => roleAccess(as)),
    part("Bad input", () => badInput(as.admin, as.parent)),
  ]);
  await part("Ledgers", async () => { await ledgers("school", as.admin, school); await ledgers("college", collegeAdmin, college); });

  console.log(`\n${passed} passed, ${failures.length} failed in ${((Date.now() - start) / 1000).toFixed(0)}s`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (failures.length) process.exitCode = 1;
    await mongoose.disconnect();
  });
