import bcrypt from "bcryptjs";
import type { Request } from "express";
import LoginHistory from "../models/loginHistory.model";
import Notification from "../models/notification.model";
import Org from "../models/org.model";
import User from "../models/user.model";
import { endSession, endUserSessions, refreshSession, startSession } from "../services/session.service";
import { DEFAULT_SETTINGS } from "../services/settings.service";
import { fail, handle, ok, phoneNumber, text } from "../utils/http";
import { logActivity } from "../utils/log";

// Compared against when the login does not exist, so both answers take the same time.
const NO_USER_HASH = bcrypt.hashSync("no-such-user", 12);

function loginFilter(identifier: string) {
  if (identifier.includes("@")) return { email: identifier.toLowerCase() };
  try {
    return { phone: phoneNumber(identifier) || "-" };
  } catch {
    return { phone: "-" };
  }
}

export const login = handle(async (req, res) => {
  const identifier = text(req.body.identifier, 120);
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (!identifier || !password) fail(400, "Enter your email or phone and password");

  const user = await User.findOne(loginFilter(identifier)).select("+password");
  const matches = await bcrypt.compare(password, user?.password ?? NO_USER_HASH);
  const allowed = Boolean(user && matches && user.status === "active");
  await LoginHistory.create({
    org: user?.org ?? null,
    user: user?._id ?? null,
    identifier,
    success: allowed,
    reason: allowed ? undefined : !user ? "Unknown login" : !matches ? "Wrong password" : "Inactive account",
    ip: req.ip,
    userAgent: text(req.headers["user-agent"], 300),
  });
  if (!user || !allowed) return fail(401, "The email, phone or password is not correct");

  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
  ok(res, await startSession(user._id, req.ip, text(req.headers["user-agent"], 300)));
});

export const refresh = handle(async (req, res) => {
  const token = text(req.body.refreshToken, 200);
  const session = token ? await refreshSession(token) : null;
  if (!session) fail(401, "Please sign in again");
  ok(res, session);
});

export const logout = handle(async (req, res) => {
  const token = text(req.body.refreshToken, 200);
  if (token) await endSession(token);
  ok(res);
});

export const me = handle(async (req: Request, res) => {
  const [org, user, unread] = await Promise.all([
    Org.findById(req.orgId).lean(),
    User.findById(req.user._id, "title photoUrl mustChangePassword").lean(),
    Notification.countDocuments({ user: req.user._id, readAt: null }),
  ]);
  ok(res, {
    ...req.user,
    title: user?.title,
    photoUrl: user?.photoUrl,
    mustChangePassword: user?.mustChangePassword ?? false,
    unread,
    org: { ...org, settings: { ...DEFAULT_SETTINGS, ...org?.settings } },
  });
});

export const changePassword = handle(async (req, res) => {
  const current = typeof req.body.current === "string" ? req.body.current : "";
  const next = typeof req.body.next === "string" ? req.body.next : "";
  const user = await User.findById(req.user._id).select("+password");
  if (!user || !(await bcrypt.compare(current, user.password))) return fail(400, "The current password is not correct");
  if (next.length < 8 || next.length > 72) fail(400, "Use a new password of 8 to 72 characters");
  if (next === current) fail(400, "Choose a password you are not using now");
  user.password = next;
  user.mustChangePassword = false;
  await user.save();
  await endUserSessions(user._id, req.sessionId);
  await logActivity(req, { action: "update", entity: "user", entityId: user._id, summary: "Changed their password" });
  ok(res);
});
