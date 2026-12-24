import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as billing from "../controllers/billing.controller";
import * as guests from "../controllers/guest.controller";
import * as rooms from "../controllers/housekeeping.controller";
import * as orders from "../controllers/order.controller";
import * as guestPage from "../controllers/public.controller";
import * as reports from "../controllers/report.controller";
import { authorize } from "../middleware/auth";

export const publicRouter = Router();
export const router = Router();

// ── Bills, payments, invoices ───────────────────────────
router.get("/folios/:id", authorize("folios", "read"), billing.getFolio);
router.post("/stays/:id/folios", authorize("folios", "create"), billing.addFolio);
router.patch("/folios/:id", authorize("folios", "update"), billing.editFolio);
router.post("/folios/:id/charges", authorize("folios", "create"), billing.addCharge);
router.post("/charges/:id/void", authorize("folios", "delete"), billing.removeCharge);
router.post("/folios/:id/move", authorize("folios", "update"), billing.move);
router.post("/charges/:id/split", authorize("folios", "update"), billing.split);
router.post("/folios/:id/discount", authorize("discounts", "create"), billing.discount);
router.get("/payments", authorize("payments", "read"), billing.listPayments);
router.post("/folios/:id/payments", authorize("payments", "create"), billing.addPayment);
router.post("/payments/:id/void", authorize("payments", "delete"), billing.removePayment);
router.post("/payments/:id/clear", authorize("payments", "update"), billing.clearCredit);
router.post("/folios/:id/invoice", authorize("invoices", "create"), billing.makeInvoice);
router.get("/invoices", authorize("invoices", "read"), billing.listInvoices);
router.get("/invoices/:id", authorize("invoices", "read"), billing.getInvoice);
router.post("/invoices/:id/credit-note", authorize("invoices", "delete"), billing.cancelInvoice);
router.post("/invoices/:id/send", authorize("invoices", "create"), billing.sendInvoice);

// ── Guests and ID ───────────────────────────────────────
router.get("/guests", authorize("guests", "read"), guests.listGuests);
router.post("/guests", authorize("guests", "create"), guests.addGuest);
router.get("/guests/:id", authorize("guests", "read"), guests.getGuest);
router.patch("/guests/:id", authorize("guests", "update"), guests.editGuest);
router.get("/guests/:id/identity", authorize("identity", "read"), guests.getIdentity);
router.put("/guests/:id/identity", authorize("identity", "create"), guests.putIdentity);
router.delete("/guests/:id/identity", authorize("identity", "delete"), guests.deleteIdentity);
router.get("/foreign-reports", authorize("identity", "read"), guests.listForeign);
router.patch("/foreign-reports/:id", authorize("identity", "update"), guests.editForeign);

// ── Housekeeping, maintenance, requests ─────────────────
router.get("/housekeeping/mine", authorize("housekeeping", "read"), rooms.mine);
router.get("/housekeeping/board", authorize("housekeeping", "read"), rooms.board);
router.get("/housekeeping/staff", authorize("housekeeping", "create"), rooms.staff);
router.patch("/housekeeping/rooms/:roomId", authorize("housekeeping", "update"), rooms.patchRoom);
router.post("/housekeeping/assign", authorize("housekeeping", "create"), rooms.assign);
router.get("/maintenance", authorize("maintenance", "read"), rooms.listTickets);
router.post("/maintenance", authorize("maintenance", "create"), rooms.addTicket);
router.get("/maintenance/staff", authorize("maintenance", "read"), rooms.ticketStaff);
router.get("/maintenance/:id", authorize("maintenance", "read"), rooms.getTicket);
router.patch("/maintenance/:id", authorize("maintenance", "update"), rooms.editTicket);
router.get("/requests", authorize("requests", "read"), rooms.listRequests);
router.post("/requests", authorize("requests", "create"), rooms.addRequest);
router.patch("/requests/:id", authorize("requests", "update"), rooms.editRequest);

// ── Menu and orders ─────────────────────────────────────
router.get("/menu", authorize("menu", "read"), orders.listMenu);
router.post("/menu", authorize("menu", "create"), orders.addMenuItem);
router.patch("/menu/:id", authorize("menu", "update"), orders.editMenuItem);
router.delete("/menu/:id", authorize("menu", "delete"), orders.removeMenuItem);
router.get("/orders/rooms", authorize("orders", "create"), orders.orderRooms);
router.get("/orders", authorize("orders", "read"), orders.listOrders);
router.post("/orders", authorize("orders", "create"), orders.addOrder);
router.patch("/orders/:id", authorize("orders", "update"), orders.editOrder);

// ── Homes and reports ───────────────────────────────────
router.get("/home/front-desk", authorize("stays", "create"), reports.frontDesk);
router.get("/home/manager", authorize("reports", "read"), reports.manager);
router.get("/home/owner", authorize("reports", "read"), reports.owner);
router.get("/home/accounts", authorize("payments", "read"), reports.accounts);
router.get("/home/kitchen", authorize("orders", "read"), reports.kitchen);
router.get("/reports/occupancy", authorize("reports", "read"), reports.occupancy);
router.get("/reports/collections", authorize("reports", "read"), reports.collections);
router.get("/reports/tax", authorize("reports", "read"), reports.tax);
router.get("/reports/receivables", authorize("reports", "read"), reports.receivables);

// ── Guest page, no login ────────────────────────────────
const slow = { success: false, message: "Too many tries. Wait a few minutes, or call the hotel." };
const windowMs = 10 * 60_000;
// Every guest on the hotel Wi-Fi shares one address, so this is generous; each link has its own tighter limit.
const perAddress = rateLimit({ windowMs, limit: 1500, message: slow });
const reads = rateLimit({ windowMs, limit: 60, message: slow, keyGenerator: (req) => `read:${req.params.token}` });
const writes = rateLimit({ windowMs, limit: 10, message: slow, keyGenerator: (req) => `write:${req.params.token}` });

publicRouter.use("/stay", perAddress, (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
publicRouter.get("/stay/:token", reads, guestPage.getPage);
publicRouter.patch("/stay/:token/details", writes, guestPage.saveDetails);
publicRouter.post("/stay/:token/requests", writes, guestPage.askHotel);
publicRouter.get("/stay/:token/menu", reads, guestPage.getMenu);
publicRouter.post("/stay/:token/orders", writes, guestPage.orderFood);
