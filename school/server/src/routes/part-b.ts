import { Router } from "express";
import * as certificates from "../controllers/certificate.controller";
import * as exams from "../controllers/exam.controller";
import * as feeSetup from "../controllers/feeSetup.controller";
import * as home from "../controllers/home.controller";
import * as library from "../controllers/library.controller";
import * as marks from "../controllers/marks.controller";
import * as notices from "../controllers/notice.controller";
import * as payments from "../controllers/payment.controller";
import * as promotion from "../controllers/promotion.controller";
import * as reports from "../controllers/report.controller";
import * as transport from "../controllers/transport.controller";
import { authorize } from "../middleware/auth";
import { orgOnly } from "../services/scope.service";

export const publicRouter = Router();
export const router = Router();

// ── Exams and results ───────────────────────────────────────
router.get("/exams", authorize("exams", "read"), exams.listExams);
router.post("/exams", authorize("exams", "create"), orgOnly, exams.createExam);
router.get("/exams/:id", authorize("exams", "read"), exams.getExam);
router.patch("/exams/:id", authorize("exams", "update"), orgOnly, exams.updateExam);
router.delete("/exams/:id", authorize("exams", "delete"), orgOnly, exams.deleteExam);
router.post("/exams/:id/papers", authorize("exams", "update"), orgOnly, exams.addMissingPapers);
router.patch("/exams/:id/papers/:paperId", authorize("exams", "update"), orgOnly, exams.updatePaper);
router.post("/exams/:id/status", authorize("exams", "update"), orgOnly, exams.setStatus);
router.get("/marks/papers", authorize("marks", "read"), marks.listPapers);
router.get("/marks/papers/:id", authorize("marks", "read"), marks.getSheet);
router.put("/marks/papers/:id", authorize("marks", "update"), marks.saveSheet);
router.get("/marks/remarks", authorize("marks", "read"), marks.getRemarks);
router.put("/marks/remarks", authorize("marks", "update"), marks.saveRemarks);
router.get("/papers/upcoming", authorize("exams", "read"), exams.upcoming);
router.get("/report-cards", authorize("exams", "read"), exams.listCards);
router.get("/report-cards/print", authorize("exams", "read"), exams.printCards);
router.get("/report-cards/:id", authorize("exams", "read"), exams.getCard);

// ── Fees ────────────────────────────────────────────────────
router.get("/fees/setup", authorize("fees", "read"), orgOnly, feeSetup.setup);
router.post("/fees/heads", authorize("fees", "create"), orgOnly, feeSetup.createHead);
router.patch("/fees/heads/:id", authorize("fees", "update"), orgOnly, feeSetup.updateHead);
router.delete("/fees/heads/:id", authorize("fees", "delete"), orgOnly, feeSetup.deleteHead);
router.post("/fees/structures", authorize("fees", "create"), orgOnly, feeSetup.createStructure);
router.patch("/fees/structures/:id", authorize("fees", "update"), orgOnly, feeSetup.updateStructure);
router.delete("/fees/structures/:id", authorize("fees", "delete"), orgOnly, feeSetup.deleteStructure);
router.post("/fees/structures/:id/generate", authorize("fees", "create"), orgOnly, feeSetup.generate);
router.get("/fees/concessions", authorize("fees", "read"), orgOnly, feeSetup.listConcessions);
router.post("/fees/concessions", authorize("fees", "create"), orgOnly, feeSetup.createConcession);
router.patch("/fees/concessions/:id", authorize("fees", "update"), orgOnly, feeSetup.updateConcession);
router.get("/fees/invoices", authorize("fees", "read"), payments.listInvoices);
router.post("/fees/invoices", authorize("fees", "create"), orgOnly, payments.createInvoice);
router.post("/fees/invoices/:id/cancel", authorize("fees", "delete"), orgOnly, payments.cancelInvoice);
router.post("/fees/invoices/:id/waive", authorize("payments", "update"), orgOnly, payments.waiveLateFee);
router.get("/fees/account/:student", authorize("fees", "read"), payments.account);
router.get("/fees/dues", authorize("payments", "read"), orgOnly, payments.dues);
router.post("/fees/reminders", authorize("payments", "create"), orgOnly, payments.sendReminders);
router.post("/receipts", authorize("payments", "create"), orgOnly, payments.createReceipt);
router.get("/receipts", authorize("payments", "read"), payments.listReceipts);
router.get("/receipts/:id", authorize("payments", "read"), payments.getReceipt);
router.post("/receipts/:id/cancel", authorize("payments", "delete"), orgOnly, payments.cancel);
router.get("/claims", authorize("claims", "read"), payments.listClaims);
router.post("/claims", authorize("claims", "create"), payments.createClaim);
router.post("/claims/:id/decide", authorize("claims", "update"), authorize("payments", "create"), orgOnly, payments.decideClaim);

// ── Notices and calendar ────────────────────────────────────
router.get("/notices", authorize("notices", "read"), notices.listNotices);
router.post("/notices", authorize("notices", "create"), notices.createNotice);
router.patch("/notices/:id", authorize("notices", "update"), orgOnly, notices.updateNotice);
router.delete("/notices/:id", authorize("notices", "delete"), orgOnly, notices.deleteNotice);
router.post("/notices/:id/read", authorize("notices", "read"), notices.readNotice);
router.get("/calendar", notices.listEvents);
router.post("/calendar", authorize("notices", "create"), orgOnly, notices.createEvent);
router.patch("/calendar/:id", authorize("notices", "update"), orgOnly, notices.updateEvent);
router.delete("/calendar/:id", authorize("notices", "delete"), orgOnly, notices.deleteEvent);

// ── Transport, library, certificates ────────────────────────
router.get("/transport/routes", authorize("transport", "read"), orgOnly, transport.listRoutes);
router.post("/transport/routes", authorize("transport", "create"), orgOnly, transport.createRoute);
router.get("/transport/routes/:id", authorize("transport", "read"), orgOnly, transport.getRoute);
router.patch("/transport/routes/:id", authorize("transport", "update"), orgOnly, transport.updateRoute);
router.delete("/transport/routes/:id", authorize("transport", "delete"), orgOnly, transport.deleteRoute);
router.get("/library/books", authorize("library", "read"), library.listBooks);
router.post("/library/books", authorize("library", "create"), orgOnly, library.createBook);
router.patch("/library/books/:id", authorize("library", "update"), orgOnly, library.updateBook);
router.delete("/library/books/:id", authorize("library", "delete"), orgOnly, library.deleteBook);
router.get("/library/issues", authorize("library", "read"), library.listIssues);
router.post("/library/issues", authorize("library", "create"), orgOnly, library.issueBook);
router.post("/library/issues/:id/return", authorize("library", "update"), orgOnly, library.returnBook);
router.get("/certificates", authorize("certificates", "read"), orgOnly, certificates.listCertificates);
router.post("/certificates", authorize("certificates", "create"), orgOnly, certificates.createCertificate);
router.get("/certificates/:id", authorize("certificates", "read"), orgOnly, certificates.getCertificate);

// ── Promotion, homes, reports ───────────────────────────────
router.get("/promotion", authorize("academics", "update"), orgOnly, promotion.preview);
router.post("/promotion", authorize("academics", "update"), orgOnly, promotion.promote);
router.get("/home/teacher", authorize("attendance", "read"), home.teacher);
router.get("/home/student", authorize("students", "read"), home.student);
router.get("/home/parent", authorize("students", "read"), home.parent);
router.get("/home/principal", authorize("reports", "read"), authorize("attendance", "read"), orgOnly, home.principal);
router.get("/home/office", authorize("enquiries", "read"), orgOnly, home.office);
router.get("/home/accounts", authorize("payments", "read"), orgOnly, home.accounts);
router.get("/home/library", authorize("library", "update"), orgOnly, home.library);
router.get("/reports/attendance", authorize("reports", "read"), authorize("attendance", "read"), orgOnly, reports.attendance);
router.get("/reports/admissions", authorize("reports", "read"), authorize("enquiries", "read"), orgOnly, reports.admissions);
router.get("/reports/collection", authorize("reports", "read"), authorize("payments", "read"), orgOnly, reports.collection);
router.get("/reports/dues", authorize("reports", "read"), authorize("payments", "read"), orgOnly, reports.dues);
router.get("/reports/results", authorize("reports", "read"), authorize("exams", "read"), orgOnly, reports.results);
router.get("/reports/records", authorize("reports", "read"), authorize("students", "update"), orgOnly, reports.records);
