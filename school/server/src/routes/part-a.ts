import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as academics from "../controllers/academics.controller";
import * as attendance from "../controllers/attendance.controller";
import * as enquiries from "../controllers/enquiry.controller";
import * as homework from "../controllers/homework.controller";
import * as institution from "../controllers/institution.controller";
import * as leaves from "../controllers/leave.controller";
import * as staff from "../controllers/staff.controller";
import * as students from "../controllers/student.controller";
import * as timetable from "../controllers/timetable.controller";
import { authorize } from "../middleware/auth";
import { orgOnly } from "../services/scope.service";

export const publicRouter = Router();
export const router = Router();

const enquiryLimit = rateLimit({ windowMs: 15 * 60_000, limit: 20, message: { success: false, message: "Too many attempts. Try again in 15 minutes." } });
publicRouter.get("/enquiry/:slug", enquiries.publicForm);
publicRouter.post("/enquiry/:slug", enquiryLimit, enquiries.submitPublic);

// ── Institution and academics ───────────────────────────────
router.get("/institution", institution.readInstitution);
router.patch("/institution", authorize("settings", "update"), orgOnly, institution.updateInstitution);

router.get("/academics/setup", authorize("academics", "read"), academics.setup);
router.post("/academics/years", authorize("academics", "create"), orgOnly, academics.createYear);
router.patch("/academics/years/:id", authorize("academics", "update"), orgOnly, academics.updateYear);
router.post("/academics/years/:id/activate", authorize("academics", "update"), orgOnly, academics.activateYear);
router.post("/academics/years/:id/copy-sections", authorize("academics", "create"), orgOnly, academics.copySections);

router.post("/academics/programmes", authorize("academics", "create"), orgOnly, academics.createProgramme);
router.patch("/academics/programmes/:id", authorize("academics", "update"), orgOnly, academics.updateProgramme);
router.delete("/academics/programmes/:id", authorize("academics", "delete"), orgOnly, academics.deleteProgramme);
router.post("/academics/levels", authorize("academics", "create"), orgOnly, academics.createLevel);
router.patch("/academics/levels/:id", authorize("academics", "update"), orgOnly, academics.updateLevel);
router.delete("/academics/levels/:id", authorize("academics", "delete"), orgOnly, academics.deleteLevel);
router.post("/academics/sections", authorize("academics", "create"), orgOnly, academics.createSection);
router.patch("/academics/sections/:id", authorize("academics", "update"), orgOnly, academics.updateSection);
router.delete("/academics/sections/:id", authorize("academics", "delete"), orgOnly, academics.deleteSection);
router.post("/academics/subjects", authorize("academics", "create"), orgOnly, academics.createSubject);
router.patch("/academics/subjects/:id", authorize("academics", "update"), orgOnly, academics.updateSubject);
router.delete("/academics/subjects/:id", authorize("academics", "delete"), orgOnly, academics.deleteSubject);
router.post("/academics/scales", authorize("academics", "create"), orgOnly, academics.createScale);
router.patch("/academics/scales/:id", authorize("academics", "update"), orgOnly, academics.updateScale);
router.delete("/academics/scales/:id", authorize("academics", "delete"), orgOnly, academics.deleteScale);

router.get("/academics/assignments", authorize("academics", "read"), academics.listAssignments);
router.put("/academics/assignments", authorize("academics", "update"), orgOnly, academics.setAssignment);

// ── Enquiries ───────────────────────────────────────────────
router.get("/enquiries", authorize("enquiries", "read"), orgOnly, enquiries.listEnquiries);
router.post("/enquiries", authorize("enquiries", "create"), orgOnly, enquiries.createEnquiry);
router.get("/enquiries/:id", authorize("enquiries", "read"), orgOnly, enquiries.getEnquiry);
router.patch("/enquiries/:id", authorize("enquiries", "update"), orgOnly, enquiries.updateEnquiry);
router.delete("/enquiries/:id", authorize("enquiries", "delete"), orgOnly, enquiries.deleteEnquiry);
router.post("/enquiries/:id/notes", authorize("enquiries", "update"), orgOnly, enquiries.addNote);

// ── Students ────────────────────────────────────────────────
router.get("/students", authorize("students", "read"), students.listStudents);
router.post("/students", authorize("students", "create"), orgOnly, students.admit);
router.get("/students/:id", authorize("students", "read"), students.getStudent);
router.patch("/students/:id", authorize("students", "update"), students.updateStudent);
router.put("/students/:id/guardians", authorize("students", "update"), orgOnly, students.updateGuardians);
router.patch("/students/:id/enrolment", authorize("students", "update"), orgOnly, students.updateEnrolment);
router.put("/students/:id/transport", authorize("transport", "update"), orgOnly, students.updateTransport);
router.put("/students/:id/consent", authorize("students", "read"), students.updateConsent);
router.post("/students/:id/login", students.canMakeFamilyLogin, orgOnly, students.studentLogin);
router.post("/guardians/:id/login", students.canMakeFamilyLogin, orgOnly, students.guardianLogin);

// ── Staff ───────────────────────────────────────────────────
router.get("/staff", authorize("staff", "read"), orgOnly, staff.listStaff);
router.post("/staff", authorize("staff", "create"), orgOnly, staff.createStaff);
router.get("/staff/:id", authorize("staff", "read"), orgOnly, staff.getStaff);
router.patch("/staff/:id", authorize("staff", "update"), orgOnly, staff.updateStaff);
router.post("/staff/:id/leave-service", authorize("staff", "update"), orgOnly, staff.endService);
router.post("/staff/:id/login", authorize("users", "create"), orgOnly, staff.staffLogin);
router.get("/me/staff", staff.getMine);
router.get("/staff-attendance", authorize("staff_attendance", "read"), orgOnly, staff.getStaffDay);
router.put("/staff-attendance", authorize("staff_attendance", "update"), orgOnly, staff.saveStaffDay);

// ── Leave ───────────────────────────────────────────────────
router.get("/leaves/staff", authorize("leaves", "read"), leaves.listStaffLeaves);
router.post("/leaves/staff", authorize("leaves", "create"), leaves.requestStaffLeave);
router.post("/leaves/staff/:id/decide", authorize("leaves", "update"), authorize("staff_attendance", "update"), orgOnly, leaves.decideStaffLeave);
router.get("/leaves/student", authorize("leaves", "read"), leaves.listStudentLeaves);
router.post("/leaves/student", authorize("leaves", "create"), leaves.requestStudentLeave);
router.post("/leaves/student/:id/decide", authorize("leaves", "update"), leaves.decideStudentLeave);
router.post("/leaves/:id/cancel", authorize("leaves", "create"), leaves.cancelLeave);

// ── Timetable ───────────────────────────────────────────────
router.get("/timetable", authorize("timetable", "read"), timetable.getTimetable);
router.get("/timetable/day", authorize("timetable", "read"), timetable.getDay);
router.put("/timetable/entry", authorize("timetable", "update"), orgOnly, timetable.saveEntry);
router.delete("/timetable/entry/:id", authorize("timetable", "delete"), orgOnly, timetable.deleteEntry);
router.get("/substitutions", authorize("timetable", "update"), orgOnly, timetable.listCovers);
router.put("/substitutions", authorize("timetable", "update"), orgOnly, timetable.saveCover);

// ── Student attendance ──────────────────────────────────────
router.get("/attendance/sheet", authorize("attendance", "read"), attendance.getSheet);
router.put("/attendance/sheet", authorize("attendance", "update"), attendance.saveSheet);
router.get("/attendance/day", authorize("attendance", "read"), attendance.getDay);
router.get("/attendance/student/:id", authorize("attendance", "read"), attendance.getStudent);
router.get("/attendance/corrections", authorize("attendance", "read"), attendance.listCorrections);
router.post("/attendance/corrections", authorize("attendance", "update"), attendance.requestCorrection);
router.post("/attendance/corrections/:id/decide", authorize("attendance", "update"), orgOnly, attendance.decideCorrection);

// ── Homework ────────────────────────────────────────────────
router.get("/homework", authorize("homework", "read"), homework.listHomework);
router.post("/homework", authorize("homework", "create"), homework.createHomework);
router.get("/homework/:id", authorize("homework", "read"), homework.getHomework);
router.patch("/homework/:id", authorize("homework", "update"), homework.updateHomework);
router.delete("/homework/:id", authorize("homework", "delete"), homework.deleteHomework);
router.put("/homework/:id/statuses", authorize("homework", "update"), homework.saveStatuses);
router.put("/homework/:id/mine", authorize("homework", "read"), homework.saveMine);
