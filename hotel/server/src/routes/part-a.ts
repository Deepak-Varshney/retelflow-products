import { Router } from "express";
import * as audit from "../controllers/audit.controller";
import * as rates from "../controllers/rate.controller";
import * as reservations from "../controllers/reservation.controller";
import * as setup from "../controllers/setup.controller";
import * as stays from "../controllers/stay.controller";
import { authorize } from "../middleware/auth";

/** Everything public lives in part B. */
export const publicRouter = Router();
export const router = Router();

// Setup
router.get("/hotel-day", setup.getHotelDay);
router.get("/tax-rules", setup.listTaxRules);
router.post("/tax-rules", authorize("settings", "update"), setup.createTaxRule);
router.delete("/tax-rules/:id", authorize("settings", "update"), setup.deleteTaxRule);
router.get("/room-types", authorize("rooms", "read"), setup.listRoomTypes);
router.post("/room-types", authorize("rooms", "create"), setup.createRoomType);
router.patch("/room-types/:id", authorize("rooms", "update"), setup.updateRoomType);
router.get("/rooms", authorize("rooms", "read"), setup.listRooms);
router.post("/rooms", authorize("rooms", "create"), setup.createRooms);
router.patch("/rooms/:id", authorize("rooms", "update"), setup.updateRoom);
router.get("/room-blocks", authorize("rooms", "read"), setup.listBlocks);
router.post("/room-blocks", authorize("maintenance", "update"), setup.addBlock);
router.patch("/room-blocks/:id/release", authorize("maintenance", "update"), setup.freeBlock);

// Rates
router.get("/rate-plans", authorize("rates", "read"), rates.listPlans);
router.post("/rate-plans", authorize("rates", "create"), rates.createPlan);
router.patch("/rate-plans/:id", authorize("rates", "update"), rates.updatePlan);
router.get("/rate-rules", authorize("rates", "read"), rates.listRules);
router.post("/rate-rules", authorize("rates", "create"), rates.createRule);
router.patch("/rate-rules/:id", authorize("rates", "update"), rates.updateRule);
router.delete("/rate-rules/:id", authorize("rates", "delete"), rates.deleteRule);
router.get("/rates/calendar", authorize("rates", "read"), rates.getRateCalendar);
router.put("/rates/cells", authorize("rates", "update"), rates.setCells);

// Availability, reservations, calendar
router.get("/availability", authorize("reservations", "read"), reservations.getAvailability);
router.post("/quote", authorize("reservations", "read"), reservations.getQuote);
router.get("/calendar", authorize("reservations", "read"), reservations.getCalendar);
router.get("/reservations", authorize("reservations", "read"), reservations.listReservations);
router.post("/reservations", authorize("reservations", "create"), reservations.book);
router.get("/reservations/:id", authorize("reservations", "read"), reservations.getReservation);
router.patch("/reservations/:id", authorize("reservations", "update"), reservations.updateReservation);
router.post("/reservations/:id/rooms", authorize("reservations", "update"), reservations.addReservationRooms);

// Stays
router.get("/stays", authorize("stays", "read"), stays.listStays);
router.get("/stays/:id", authorize("stays", "read"), stays.getStay);
router.patch("/stays/:id", authorize("stays", "update"), stays.updateStay);
router.post("/stays/:id/check-in", authorize("stays", "create"), stays.doCheckIn);
router.patch("/stays/:id/dates", authorize("stays", "update"), stays.updateDates);
router.get("/stays/:id/move-options", authorize("stays", "read"), stays.getMoveOptions);
router.patch("/stays/:id/move", authorize("stays", "update"), stays.move);
router.patch("/stays/:id/rates", authorize("stays", "update"), stays.updateRates);
router.get("/stays/:id/cancel-preview", authorize("reservations", "read"), stays.cancelPreview);
router.post("/stays/:id/cancel", authorize("reservations", "delete"), stays.cancel);
router.post("/stays/:id/reinstate", authorize("reservations", "delete"), stays.reinstate);
router.post("/stays/:id/post-nights", authorize("folios", "update"), stays.postNightsNow);
router.get("/stays/:id/check-out", authorize("stays", "read"), stays.getCheckOut);
router.post("/stays/:id/check-out", authorize("stays", "update"), stays.doCheckOut);
router.post("/stays/:id/guest-link", authorize("stays", "update"), stays.guestLink);

// Night audit
router.get("/night-audit", authorize("audit", "read"), audit.getPreview);
router.post("/night-audit", authorize("audit", "create"), audit.run);
router.get("/night-audit/history", authorize("audit", "read"), audit.history);
