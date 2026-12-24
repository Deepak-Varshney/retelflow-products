"use server";

import { mutate } from "@/api/base";
import type { AttendanceSaved, AttendanceStatus } from "@/lib/types";

export async function saveRegister(sheet: { section: string; date: string; period: number; subject?: string; version: number | null; clientKey: string; exceptions: { student: string; status: AttendanceStatus; note?: string }[] }) {
  return mutate<AttendanceSaved>("/attendance/sheet", "PUT", sheet, ["/attendance", `/attendance/${sheet.section}`, "/principal", "/office"]);
}
