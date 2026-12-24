import { Router, type NextFunction, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import * as admissions from "../controllers/admission.controller";
import * as appointments from "../controllers/appointment.controller";
import * as consultations from "../controllers/consultation.controller";
import * as discharge from "../controllers/discharge.controller";
import * as doctors from "../controllers/doctor.controller";
import * as inpatients from "../controllers/inpatient.controller";
import * as patients from "../controllers/patient.controller";
import * as pub from "../controllers/public.controller";
import * as services from "../controllers/service.controller";
import * as vitals from "../controllers/vitals.controller";
import * as wards from "../controllers/ward.controller";
import { authorize } from "../middleware/auth";

/* Public queue pages, mounted at /api/public */

export const publicRouter = Router();
publicRouter.use(rateLimit({ windowMs: 60_000, limit: 60, message: { success: false, message: "Too many requests. Try again in a minute." } }));
publicRouter.use((_req: Request, res: Response, next: NextFunction) => {
  res.set("Cache-Control", "no-store");
  next();
});
publicRouter.get("/token/:code", pub.tokenStatus);
publicRouter.get("/display/:code", pub.display);

export const router = Router();

/* Setup */

router.get("/doctors", authorize("doctors", "read"), doctors.listDoctors);
router.post("/doctors", authorize("doctors", "create"), doctors.createDoctor);
router.get("/doctors/:id", authorize("doctors", "read"), doctors.getDoctor);
router.patch("/doctors/:id", authorize("doctors", "update"), doctors.updateDoctor);
router.put("/doctors/:id/leaves", authorize("doctors", "update"), doctors.setLeaves);
router.get("/doctors/:id/slots", authorize("appointments", "read"), doctors.getSlots);

router.get("/services", authorize("services", "read"), services.listServices);
router.post("/services", authorize("services", "create"), services.createService);
router.patch("/services/:id", authorize("services", "update"), services.updateService);

router.get("/wards", authorize("beds", "read"), wards.listWards);
router.post("/wards", authorize("beds", "create"), wards.createWard);
router.patch("/wards/:id", authorize("beds", "update"), authorize("settings", "update"), wards.updateWard);
router.post("/wards/:id/beds", authorize("beds", "create"), wards.addBeds);
router.get("/beds/board", authorize("beds", "read"), wards.board);
router.patch("/beds/:id", authorize("beds", "update"), wards.updateBed);
router.delete("/beds/:id", authorize("beds", "delete"), wards.deleteBed);

/* Patients */

router.get("/patients", authorize("patients", "read"), patients.listPatients);
router.get("/patients/duplicates", authorize("patients", "create"), patients.duplicates);
router.post("/patients", authorize("patients", "create"), patients.createPatient);
router.get("/patients/:id", authorize("patients", "read"), patients.getPatient);
router.patch("/patients/:id", authorize("patients", "update"), patients.updatePatient);
router.patch("/patients/:id/allergies", authorize("clinical", "update"), patients.setAllergies);
router.patch("/patients/:id/conditions", authorize("clinical", "update"), patients.setConditions);
router.get("/patients/:id/chart", authorize("clinical", "read"), patients.getChart);
router.post("/patients/:id/access", authorize("clinical", "read"), patients.requestAccess);

/* Appointments and queue */

router.get("/appointments", authorize("appointments", "read"), appointments.listAppointments);
router.post("/appointments", authorize("appointments", "create"), appointments.createAppointment);
router.get("/appointments/:id", authorize("appointments", "read"), appointments.getAppointment);
router.patch("/appointments/:id", authorize("appointments", "update"), appointments.updateAppointment);
router.post("/appointments/:id/move", authorize("appointments", "update"), appointments.moveAppointment);
router.get("/queue", authorize("appointments", "read"), appointments.getQueue);
router.post("/queue/:doctorId/next", authorize("appointments", "update"), appointments.callNext);
router.get("/follow-ups", authorize("appointments", "create"), appointments.listFollowUps);
router.post("/follow-ups/:consultationId/remind", authorize("appointments", "create"), appointments.remindFollowUp);

/* Vitals, consultation, prescription */

router.post("/vitals", authorize("vitals", "create"), vitals.createVitals);
router.post("/vitals/:id/void", authorize("vitals", "update"), vitals.voidVitals);
router.get("/appointments/:id/consult", authorize("consultations", "read"), authorize("clinical", "read"), consultations.openConsult);
router.patch("/consultations/:id", authorize("consultations", "update"), consultations.saveConsultation);
router.post("/consultations/:id/sign", authorize("consultations", "update"), consultations.signConsultation);
router.post("/consultations/:id/addenda", authorize("consultations", "update"), consultations.addConsultationAddendum);
router.get("/consultations/:id/print", authorize("consultations", "read"), consultations.printConsultation);
// Prescribers and inpatient prescribers both use this, so the controller checks for either permission.
router.post("/allergy-check", consultations.checkAllergies);
router.get("/rx-templates", authorize("consultations", "create"), consultations.listTemplates);
router.post("/rx-templates", authorize("consultations", "create"), consultations.createTemplate);
router.patch("/rx-templates/:id", authorize("consultations", "create"), consultations.updateTemplate);
router.delete("/rx-templates/:id", authorize("consultations", "create"), consultations.deleteTemplate);

/* Admissions */

router.get("/admissions", authorize("admissions", "read"), admissions.listAdmissions);
router.post("/admissions", authorize("admissions", "create"), admissions.createAdmission);
router.get("/admissions/:id", authorize("admissions", "read"), admissions.getAdmission);
router.patch("/admissions/:id", authorize("admissions", "update"), admissions.updateAdmission);
router.post("/admissions/:id/transfer", authorize("admissions", "update"), admissions.transfer);
router.post("/admissions/:id/leave", authorize("admissions", "update"), admissions.leave);
router.get("/admissions/:id/bedside", authorize("clinical", "read"), inpatients.bedside);
router.get("/rounds", authorize("clinical", "read"), inpatients.rounds);
router.post("/admissions/:id/notes", authorize("notes", "create"), inpatients.addNote);
router.post("/notes/:id/addenda", authorize("notes", "create"), inpatients.addNoteAddendum);
router.get("/admissions/:id/medication-orders", authorize("medication-orders", "read"), inpatients.listOrders);
router.post("/admissions/:id/medication-orders", authorize("medication-orders", "create"), inpatients.createOrder);
router.post("/medication-orders/:id/stop", authorize("medication-orders", "update"), inpatients.stopOrder);
router.post("/medication-orders/:id/doses", authorize("doses", "create"), inpatients.recordDose);
router.post("/doses/:id/void", authorize("doses", "update"), inpatients.voidDose);
router.get("/admissions/:id/discharge", authorize("discharge", "read"), discharge.getSummary);
router.patch("/admissions/:id/discharge", authorize("discharge", "update"), discharge.saveSummary);
router.post("/admissions/:id/discharge/sign", authorize("discharge", "update"), discharge.signSummary);
router.post("/admissions/:id/discharge/addenda", authorize("discharge", "update"), discharge.addSummaryAddendum);
router.get("/admissions/:id/discharge/print", authorize("discharge", "read"), discharge.printSummary);
