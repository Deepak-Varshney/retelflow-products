import type { Request } from "express";
import ActivityLog from "../models/activityLog.model";

type Entry = { action: string; entity: string; entityId?: unknown; summary: string; before?: unknown; after?: unknown };

/** Records who did what. A logging failure never fails the user's action. */
export async function logActivity(req: Request, { entityId, ...entry }: Entry) {
  try {
    await ActivityLog.create({
      ...entry,
      entityId: entityId ? String(entityId) : undefined,
      org: req.orgId,
      user: req.user._id,
      userName: req.user.name,
      roleName: req.user.roleName,
      ip: req.ip,
    });
  } catch (err) {
    console.error("Activity log failed:", err);
  }
}
