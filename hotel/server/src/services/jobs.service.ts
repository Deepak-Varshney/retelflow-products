import mongoose from "mongoose";
import cron from "node-cron";
import Org from "../models/org.model";
import type { Oid } from "../utils/hotel";
import { autoAudit } from "./audit.service";
import { cleanUp, repair } from "./cleanup.service";
import { remindForeignReports } from "./guest.service";

let running = false;

/** Runs the jobs one after another for every hotel. One failing job never stops the rest. */
async function run(tag: string, jobs: ((org: Oid) => Promise<void>)[]) {
  if (running || mongoose.connection.readyState !== 1) return;
  running = true;
  try {
    const hotels = await Org.find({ status: "active" }, "_id").lean();
    for (const { _id } of hotels) for (const job of jobs) await job(_id).catch((err) => console.error(`[${tag}] ${job.name}:`, err));
  } catch (err) {
    console.error(`[${tag}]`, err);
  } finally {
    running = false;
  }
}

/** Scheduled jobs, in the Asia/Kolkata timezone. */
export function startJobs() {
  // Locks from before a crash last 10 seconds, so the first run waits for them to end. Held nights last 2 minutes.
  const start = () => void setTimeout(() => void run("start", [repair, cleanUp]), 15_000);
  if (mongoose.connection.readyState === 1) start();
  else mongoose.connection.once("connected", start);
  cron.schedule("*/5 * * * *", () => void run("timer", [cleanUp, remindForeignReports, autoAudit]), { timezone: "Asia/Kolkata" });
}
