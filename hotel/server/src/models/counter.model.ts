import { Schema, model, type Types } from "mongoose";

interface ICounter {
  org: Types.ObjectId;
  key: string;
  value: number;
}

const counterSchema = new Schema<ICounter>({
  org: { type: Schema.Types.ObjectId, ref: "Org", required: true },
  key: { type: String, required: true },
  value: { type: Number, default: 0 },
});
counterSchema.index({ org: 1, key: 1 }, { unique: true });

const Counter = model<ICounter>("Counter", counterSchema);

/** Atomic running number, e.g. `await nextNumber(org, "invoice:2026-27")` gives 1, 2, 3... */
export async function nextNumber(org: Types.ObjectId, key: string): Promise<number> {
  const bump = () => Counter.findOneAndUpdate({ org, key }, { $inc: { value: 1 } }, { new: true, upsert: true });
  // Two first calls at once can both try to insert; the loser retries as an update.
  const row = await bump().catch((err) => (err?.code === 11000 ? bump() : Promise.reject(err)));
  return row!.value;
}

export default Counter;
