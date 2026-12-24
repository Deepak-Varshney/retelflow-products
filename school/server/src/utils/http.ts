import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Stops the request with a message the user can read. */
export function fail(status: number, message: string): never {
  throw new HttpError(status, message);
}

type MongoLikeError = { name?: string; code?: number; message?: string; errors?: Record<string, { message: string }> };

/** Wraps an async controller and turns thrown errors into JSON responses. */
export const handle =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch((error: unknown) => {
      if (res.headersSent) return;
      if (error instanceof HttpError) return void res.status(error.status).json({ success: false, message: error.message });
      const err = error as MongoLikeError;
      if (err.code === 11000) return void res.status(409).json({ success: false, message: "This record already exists" });
      if (err.name === "ValidationError")
        return void res.status(400).json({ success: false, message: Object.values(err.errors ?? {})[0]?.message ?? "Some details are not valid" });
      if (err.name === "CastError") return void res.status(400).json({ success: false, message: "Some details are not valid" });
      console.error(err);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    });
  };

export const ok = (res: Response, data: unknown = null, status = 200) => res.status(status).json({ success: true, data });

export const page = (req: Request) => {
  const limit = Math.min(Math.max(Math.trunc(Number(req.query.limit)) || 25, 1), 100);
  const pageNo = Math.min(Math.max(Math.trunc(Number(req.query.page)) || 1, 1), 1_000_000);
  return { limit, skip: (pageNo - 1) * limit, page: pageNo };
};

export const list = (res: Response, items: unknown[], total: number, req: Request) => {
  const { page: pageNo, limit } = page(req);
  return ok(res, { items, total, page: pageNo, limit });
};

/** A trimmed string from any input. Objects and arrays become an empty string. NUL is dropped: MongoDB refuses it in a search. */
export const text = (value: unknown, max = 500): string =>
  typeof value === "string" || typeof value === "number" ? String(value).replaceAll("\0", "").trim().slice(0, max) : "";

/** Case-insensitive search regex with special characters escaped. */
export const rx = (value: unknown) => new RegExp(text(value, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

export function objectId(value: unknown, label = "Record"): Types.ObjectId {
  if (value instanceof Types.ObjectId) return value;
  const id = text(value, 40);
  if (!/^[a-f\d]{24}$/i.test(id)) fail(400, `${label} is not valid`);
  return new Types.ObjectId(id);
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], label = "Value"): T {
  if (!allowed.includes(value as T)) fail(400, `${label} is not valid`);
  return value as T;
}

/** Reads an amount in whole paise. */
export function paise(value: unknown, label = "Amount", { min = 0, max = 100_000_000_00 } = {}): number {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < min || n > max) fail(400, `${label} is not valid`);
  return n;
}

/** Years outside 1900 to 2100 are typing mistakes, and would break date sums and day-by-day loops. */
export function calendarDay(value: unknown, label = "Date"): string {
  const day = text(value, 10);
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(day) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day)
    fail(400, `${label} is not valid`);
  return day;
}

/** An Indian mobile as +91XXXXXXXXXX; other numbers must include their country code. Empty stays empty. */
export function phoneNumber(value: unknown): string {
  const raw = text(value, 24).replace(/[\s()-]/g, "");
  if (!raw) return "";
  const local = raw.replace(/^(?:\+?91|0)(?=\d{10}$)/, "");
  if (/^[6-9]\d{9}$/.test(local)) return `+91${local}`;
  if (/^\+[1-9]\d{6,14}$/.test(raw)) return raw;
  return fail(400, "Enter a valid phone number");
}

export const clientIp = (req: Request) => req.ip;
