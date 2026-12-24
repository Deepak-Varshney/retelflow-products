import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { Types } from "mongoose";
import Session from "../models/session.model";

const minutes = () => Number(process.env.ACCESS_TOKEN_MINUTES) || 30;
const days = () => Number(process.env.SESSION_DAYS) || 30;
const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

function accessToken(userId: Types.ObjectId, sessionId: Types.ObjectId) {
  const token = jwt.sign({ userId, sessionId }, process.env.JWT_ACCESS_SECRET as string, { expiresIn: minutes() * 60 });
  return { accessToken: token, accessExpiresIn: minutes() * 60 };
}

export async function startSession(userId: Types.ObjectId, ip?: string, userAgent?: string) {
  const refreshToken = crypto.randomBytes(32).toString("base64url");
  const session = await Session.create({ user: userId, tokenHash: hash(refreshToken), ip, userAgent, expiresAt: new Date(Date.now() + days() * 86_400_000) });
  return { ...accessToken(userId, session._id), refreshToken, refreshExpiresIn: days() * 86_400 };
}

export async function refreshSession(refreshToken: string) {
  const session = await Session.findOne({ tokenHash: hash(refreshToken), expiresAt: { $gt: new Date() } });
  return session ? accessToken(session.user, session._id) : null;
}

export const endSession = (refreshToken: string) => Session.deleteOne({ tokenHash: hash(refreshToken) });

/** Signs the user out everywhere, optionally keeping the device they are on. */
export const endUserSessions = (user: Types.ObjectId, except?: string) => Session.deleteMany(except ? { user, _id: { $ne: except } } : { user });
