import { Router } from "express";
import rateLimit from "express-rate-limit";
import * as auth from "../controllers/auth.controller";
import * as org from "../controllers/org.controller";
import * as roles from "../controllers/role.controller";
import * as users from "../controllers/user.controller";
import { authorize, verifyToken } from "../middleware/auth";
import { text } from "../utils/http";

const router = Router();

const tooMany = { success: false, message: "Too many attempts. Try again in 15 minutes." };
// One limit per account and one per address, so neither guessing one login nor spraying many gets far.
const perAccount = rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, message: tooMany, keyGenerator: (req) => `login:${text(req.body?.identifier, 120).toLowerCase()}` });
const perAddress = rateLimit({ windowMs: 15 * 60_000, limit: 60, skipSuccessfulRequests: true, message: tooMany });

router.post("/auth/login", perAddress, perAccount, auth.login);
router.post("/auth/refresh", auth.refresh);
router.post("/auth/logout", auth.logout);
router.get("/auth/me", verifyToken, auth.me);
router.post("/auth/change-password", verifyToken, auth.changePassword);

router.get("/users", verifyToken, authorize("users", "read"), users.listUsers);
router.post("/users", verifyToken, authorize("users", "create"), users.createUser);
router.patch("/users/:id", verifyToken, authorize("users", "update"), users.updateUser);

router.get("/roles", verifyToken, authorize("roles", "read"), roles.listRoles);
router.post("/roles", verifyToken, authorize("roles", "create"), roles.createRole);
router.patch("/roles/:id", verifyToken, authorize("roles", "update"), roles.updateRole);
router.delete("/roles/:id", verifyToken, authorize("roles", "delete"), roles.deleteRole);

router.get("/org", verifyToken, authorize("settings", "read"), org.getOrg);
router.patch("/org", verifyToken, authorize("settings", "update"), org.updateOrg);
router.get("/activity", verifyToken, authorize("activity", "read"), org.listActivity);
router.get("/login-history", verifyToken, authorize("activity", "read"), org.listLogins);
router.get("/messages", verifyToken, authorize("activity", "read"), org.listMessages);

router.get("/notifications", verifyToken, org.listNotifications);
router.post("/notifications/read", verifyToken, org.readNotifications);

export default router;
