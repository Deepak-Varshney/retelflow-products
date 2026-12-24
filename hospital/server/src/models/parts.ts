import { Schema, type Types } from "mongoose";

/** Who did something, copied so history survives a renamed login. */
export type By = { _id: Types.ObjectId; name: string };

export const bySchema = new Schema<By>({ _id: { type: Schema.Types.ObjectId, required: true }, name: { type: String, required: true } });

export const refTo = (ref: string, required = false) => ({ type: Schema.Types.ObjectId, ref, required });

const wholeNumber = { validator: Number.isInteger, message: "Amounts must be whole numbers" };
export const amount = (extra: { required?: boolean; default?: number; min?: number } = { default: 0 }) => ({ type: Number, validate: wholeNumber, ...extra });

/** Unique only where the optional field is present. */
export const uniqueWhenSet = (field: string) => ({ unique: true, partialFilterExpression: { [field]: { $exists: true } } });
