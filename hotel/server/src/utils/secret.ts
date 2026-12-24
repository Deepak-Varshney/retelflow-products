import crypto from "crypto";
import { fail } from "./http";

function key(): Buffer {
  const hex = process.env.DATA_KEY ?? "";
  if (!/^[0-9a-f]{64}$/i.test(hex)) {
    console.error("[secret] DATA_KEY is missing or is not 32 bytes of hex");
    fail(500, "ID records cannot be saved right now.");
  }
  return Buffer.from(hex, "hex");
}

/** AES-256-GCM. The result holds the iv, the auth tag and the data. */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
}

/** Empty when the value cannot be read, so one bad record never breaks a list. */
export function decrypt(value: string | null | undefined): string {
  if (!value) return "";
  try {
    const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64url"));
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    console.error("[secret] A stored value could not be decrypted");
    return "";
  }
}
