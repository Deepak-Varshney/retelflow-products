import type { Types } from "mongoose";
import Message, { type IMessage } from "../models/message.model";
import Notification from "../models/notification.model";

export async function notify({ org, users, title, body, href }: { org: Types.ObjectId; users: Types.ObjectId[]; title: string; body?: string; href?: string }) {
  if (!users.length) return;
  await Notification.insertMany(users.map((user) => ({ org, user, title, body, href })), { ordered: false }).catch((err) => console.error("Notify failed:", err));
}

async function sendWhatsApp(to: string, template: string, body: string) {
  const { WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_API_VERSION = "v21.0" } = process.env;
  const res = await fetch(`https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: to.replace(/\D/g, ""),
      type: "template",
      template: { name: template, language: { code: "en" }, components: [{ type: "body", parameters: [{ type: "text", text: body }] }] },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`WhatsApp replied ${res.status}`);
}

/**
 * Records an outgoing message and sends it when a provider is connected.
 * Only WhatsApp has a provider; everything else is stored as `recorded`.
 */
export async function sendMessage({ org, to, channel, template, body }: Pick<IMessage, "org" | "to" | "channel" | "template" | "body">) {
  let status: IMessage["status"] = "recorded";
  let error: string | undefined;
  if (channel === "whatsapp" && process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) {
    try {
      await sendWhatsApp(to, template, body);
      status = "sent";
    } catch (err) {
      status = "failed";
      error = err instanceof Error ? err.message : "Could not send";
    }
  }
  return Message.create({ org, to, channel, template, body, status, error });
}
