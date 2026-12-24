import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { Types } from "mongoose";
import { OWNER_KEY, type Action, type Permissions } from "../config/actions";
import { ALL_PERMISSIONS } from "../config/permissions";
import Session from "../models/session.model";
import User from "../models/user.model";
import type { IOrg } from "../models/org.model";
import type { IRole } from "../models/role.model";

export interface AuthUser {
  _id: Types.ObjectId;
  org: Types.ObjectId;
  name: string;
  email?: string;
  phone?: string;
  role: Types.ObjectId;
  roleKey: string;
  roleName: string;
  permissions: Permissions;
  linkedTo: Types.ObjectId | null;
  isSuperadmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user: AuthUser;
      orgId: Types.ObjectId;
      sessionId: string;
    }
  }
}

const deny = (res: Response, status: number, message: string) => void res.status(status).json({ success: false, message });

/** 417 tells the web app the access token has expired and can be refreshed. */
export const verifyToken = async (req: Request, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return deny(res, 401, "Please sign in");
  let claims: { userId: string; sessionId: string };
  try {
    claims = jwt.verify(header.slice(7), process.env.JWT_ACCESS_SECRET as string, { algorithms: ["HS256"] }) as typeof claims;
  } catch (err) {
    return err instanceof jwt.TokenExpiredError ? deny(res, 417, "Session expired") : deny(res, 401, "Please sign in again");
  }
  try {
    const [user, session] = await Promise.all([
      User.findById(claims.userId).populate<{ role: IRole & { _id: Types.ObjectId } }>("role").populate<{ org: IOrg & { _id: Types.ObjectId } }>("org", "status").lean(),
      Session.exists({ _id: claims.sessionId, user: claims.userId, expiresAt: { $gt: new Date() } }),
    ]);
    if (!user || !session || !user.role || !user.org || user.status !== "active") return deny(res, 401, "Please sign in again");
    if (user.org.status !== "active" && !user.isSuperadmin) return deny(res, 401, "This account is suspended. Contact support.");
    req.user = {
      _id: user._id,
      org: user.org._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role._id,
      roleKey: user.role.key,
      roleName: user.role.name,
      permissions: user.isSuperadmin || user.role.key === OWNER_KEY ? ALL_PERMISSIONS : user.role.permissions,
      linkedTo: user.linkedTo ?? null,
      isSuperadmin: user.isSuperadmin,
    };
    req.orgId = user.org._id;
    req.sessionId = claims.sessionId;
    next();
  } catch (err) {
    console.error(err);
    deny(res, 500, "Something went wrong. Please try again.");
  }
};

export const can = (user: AuthUser, resource: string, action: Action) => Boolean(user.permissions[resource]?.includes(action));

/** Use after verifyToken. This checks the role only; row scope belongs in the controller. */
export const authorize = (resource: string, action: Action) => (req: Request, res: Response, next: NextFunction) =>
  can(req.user, resource, action) ? next() : deny(res, 403, "You do not have access to this");
