"use server";

import { mutate } from "@/api/base";
import type { Order, OrderStatus, OrderType } from "@/lib/types";

const PATHS = ["/kitchen", "/orders", "/night-audit"];
const seg = encodeURIComponent;

export async function placeOrder(body: { clientKey: string; stay: string; type: OrderType; items: { menuItem: string; qty: number; note?: string }[]; note?: string }) {
  return mutate<Order>("/orders", "POST", body, PATHS);
}

export async function moveOrder(id: string, status: OrderStatus) {
  return mutate<Order>(`/orders/${seg(id)}`, "PATCH", { status }, PATHS);
}

export async function cancelOrder(id: string, reason: string) {
  return mutate<Order>(`/orders/${seg(id)}`, "PATCH", { status: "cancelled", reason }, PATHS);
}
