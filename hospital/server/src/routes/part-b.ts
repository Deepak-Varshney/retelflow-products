import { Router } from "express";
import * as billing from "../controllers/billing.controller";
import * as home from "../controllers/home.controller";
import * as lab from "../controllers/lab.controller";
import * as pharmacy from "../controllers/pharmacy.controller";
import * as reports from "../controllers/report.controller";
import { authorize } from "../middleware/auth";

export const publicRouter = Router();
export const router = Router();

/* Role homes */

router.get("/home/doctor", authorize("consultations", "read"), home.doctor);
router.get("/home/nurse", authorize("doses", "read"), home.nurse);
router.get("/home/reception", authorize("appointments", "create"), home.reception);
router.get("/home/billing", authorize("bills", "read"), home.billing);
router.get("/home/pharmacy", authorize("sales", "create"), home.pharmacy);
router.get("/home/lab", authorize("lab-results", "read"), home.lab);
router.get("/home/admin", authorize("reports", "read"), home.admin);

/* Lab */

router.get("/lab-tests", authorize("lab-tests", "read"), lab.listTests);
router.get("/lab-tests/search", authorize("lab-tests", "read"), lab.searchTests);
router.post("/lab-tests", authorize("lab-tests", "create"), lab.createTest);
router.get("/lab-tests/:id", authorize("lab-tests", "read"), lab.getTest);
router.patch("/lab-tests/:id", authorize("lab-tests", "update"), lab.updateTest);

router.get("/lab-orders", authorize("lab-orders", "read"), lab.listOrders);
router.post("/lab-orders", authorize("lab-orders", "create"), lab.createOrder);
router.get("/lab-orders/:id", authorize("lab-results", "read"), lab.getOrder);
router.post("/lab-orders/:id/collect", authorize("lab-orders", "update"), lab.collectSample);
router.patch("/lab-orders/:id/results", authorize("lab-results", "update"), lab.enterResults);
router.post("/lab-orders/:id/verify", authorize("lab-verify", "update"), lab.verifyOrder);
router.post("/lab-orders/:id/revise", authorize("lab-verify", "update"), lab.reviseOrder);
router.post("/lab-orders/:id/cancel", authorize("lab-orders", "update"), lab.cancelOrder);
router.post("/lab-orders/:id/seen", authorize("lab-results", "read"), lab.markSeen);
router.get("/lab-orders/:id/print", authorize("lab-results", "read"), lab.printOrder);

/* Pharmacy */

router.get("/medicines", authorize("medicines", "read"), pharmacy.listMedicines);
router.get("/medicines/search", authorize("medicines", "read"), pharmacy.searchMedicines);
router.post("/medicines", authorize("medicines", "create"), pharmacy.createMedicine);
router.get("/medicines/:id", authorize("medicines", "read"), authorize("purchases", "read"), pharmacy.getMedicine);
router.patch("/medicines/:id", authorize("medicines", "update"), pharmacy.updateMedicine);
router.post("/batches/:id/adjust", authorize("medicines", "update"), pharmacy.adjustStock);

router.get("/suppliers", authorize("purchases", "read"), pharmacy.listSuppliers);
router.post("/suppliers", authorize("purchases", "create"), pharmacy.createSupplier);
router.patch("/suppliers/:id", authorize("purchases", "update"), pharmacy.updateSupplier);
router.get("/purchases", authorize("purchases", "read"), pharmacy.listPurchases);
router.post("/purchases", authorize("purchases", "create"), pharmacy.createPurchase);
router.get("/purchases/:id", authorize("purchases", "read"), pharmacy.getPurchase);

router.get("/prescriptions/to-dispense", authorize("sales", "create"), pharmacy.toDispense);
router.get("/sales", authorize("sales", "read"), pharmacy.listSales);
router.post("/sales", authorize("sales", "create"), pharmacy.createSale);
router.get("/sales/:id", authorize("sales", "read"), pharmacy.getSale);
router.post("/sales/:id/return", authorize("sales", "update"), pharmacy.createReturn);

/* Billing */

router.get("/charges", authorize("charges", "read"), billing.listCharges);
router.post("/charges", authorize("charges", "create"), billing.createCharge);
router.post("/charges/:id/cancel", authorize("charges", "delete"), billing.cancelServiceCharge);

router.get("/bills", authorize("bills", "read"), billing.listBills);
router.post("/bills", authorize("bills", "create"), billing.createBill);
router.get("/bills/:id", authorize("bills", "read"), billing.getBill);
router.get("/bills/:id/print", authorize("bills", "read"), billing.printBill);
router.post("/bills/:id/credit", authorize("bills", "update"), billing.createCredit);
router.post("/bills/:id/cancel", authorize("bills", "update"), billing.cancelBillById);
// Front desk or billing may look, so the controller checks for either permission.
router.get("/admissions/:id/running-bill", billing.getRunningBill);
router.post("/admissions/:id/final-bill", authorize("bills", "create"), authorize("bills", "update"), billing.createFinalBill);

router.get("/payments", authorize("payments", "read"), billing.listPayments);
router.post("/payments", authorize("payments", "create"), billing.createPayment);
router.get("/payments/:id/print", authorize("payments", "read"), billing.printPayment);
router.post("/refunds", authorize("refunds", "create"), billing.createRefund);

/* Reports */

// Cashiers without the reports permission get their own entries, so the controller checks for either.
router.get("/reports/collections", reports.collections);
router.get("/reports/revenue", authorize("reports", "read"), reports.revenue);
router.get("/reports/opd", authorize("reports", "read"), reports.opd);
router.get("/reports/occupancy", authorize("reports", "read"), reports.occupancy);
router.get("/reports/stock", authorize("stock-reports", "read"), reports.stock);
router.get("/reports/h1", authorize("stock-reports", "read"), reports.h1);
router.get("/access-log", authorize("access-log", "read"), reports.accessLog);
