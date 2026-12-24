import type { FilterQuery, HydratedDocument, Model, Types, UpdateQuery } from "mongoose";
import { fail } from "./http";

const HOLD_MS = 10_000;
const TRIES = 5;
const WAIT_MS = 100;
const NAMES: Record<string, string> = { Folio: "bill", Stay: "stay", Reservation: "booking" };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `fn` while nobody else can change the same record. The record is read again after locking and passed on.
 * Lock the stay first, then the booking, then bills.
 */
export async function withLock<T, R>(model: Model<T>, org: Types.ObjectId, id: Types.ObjectId, fn: (doc: HydratedDocument<T>) => Promise<R>): Promise<R> {
  const record = { _id: id, org } as FilterQuery<T>;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt) await pause(WAIT_MS);
    const now = new Date();
    const busyUntil = new Date(now.getTime() + HOLD_MS);
    const free = { ...record, $or: [{ busyUntil: null }, { busyUntil: { $lt: now } }] } as FilterQuery<T>;
    const doc = await model.findOneAndUpdate(free, { $set: { busyUntil } } as unknown as UpdateQuery<T>, { new: true, timestamps: false });
    if (doc) {
      try {
        return await fn(doc as HydratedDocument<T>);
      } finally {
        // Only our own lock: if this ran past the limit, someone else may hold it now.
        await model.updateOne({ ...record, busyUntil } as FilterQuery<T>, { $set: { busyUntil: null } } as unknown as UpdateQuery<T>, { timestamps: false });
      }
    }
    if (!attempt && !(await model.exists(record))) fail(404, `This ${NAMES[model.modelName] ?? "record"} was not found.`);
  }
  return fail(409, "Someone else is changing this. Try again in a moment.");
}
