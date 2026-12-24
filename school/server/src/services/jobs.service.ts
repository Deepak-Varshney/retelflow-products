import mongoose from "mongoose";
import cron from "node-cron";
import { settleStragglers } from "./receipts.service";

/** Scheduled jobs. Register them with node-cron and the Asia/Kolkata timezone. */
export function startJobs() {
  let running = false;
  // Finishes receipts that a crash or restart left half done.
  cron.schedule(
    "*/2 * * * *",
    async () => {
      if (running || mongoose.connection.readyState !== 1) return;
      running = true;
      try {
        await settleStragglers();
      } catch (err) {
        console.error("[receipts]", err);
      } finally {
        running = false;
      }
    },
    { timezone: "Asia/Kolkata" },
  );
}
