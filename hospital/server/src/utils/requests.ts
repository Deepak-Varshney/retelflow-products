import crypto from "crypto";
import type { Request } from "express";
import { Types } from "mongoose";
import { fail, text } from "./http";
import { asList, type Body } from "./input";

/** The same key always gives the same id, so two copies of one request meet on the same record. */
export const keyId = (org: Types.ObjectId, key: string) => new Types.ObjectId(crypto.createHash("sha256").update(`${org}:${key}`).digest("hex").slice(0, 24));

export const hasDates = (req: Request) => Boolean(req.query.from || req.query.to);

/** A non-empty list of objects from a request body. */
export function rows(value: unknown, label: string, max = 100): Body[] {
  const items = asList(value, max, "The list");
  if (!items.length) fail(400, `Add at least one ${label}.`);
  if (items.some((row) => typeof row !== "object" || row === null || Array.isArray(row))) fail(400, "Some details are not valid");
  return items as Body[];
}

export const reasonText = (value: unknown, message = "Enter a reason.") => text(value, 300) || fail(400, message);
