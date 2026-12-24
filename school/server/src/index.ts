import "dotenv/config";
import express from "express";
import compression from "compression";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import "./config/connection";
import baseRoutes from "./routes/base";
import productRoutes, { publicRoutes } from "./routes/product";
import { startJobs } from "./services/jobs.service";
import { verifyToken } from "./middleware/auth";

if (!process.env.JWT_ACCESS_SECRET) throw new Error("JWT_ACCESS_SECRET is not set");

const app = express();
app.set("trust proxy", 1);
// Plain string query values only, so ?status[$ne]=x can never reach a filter as an object.
app.set("query parser", "simple");
app.use(helmet());
app.use(compression());
app.use(cors({ origin: (process.env.ALLOWED_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean) }));
app.use(express.json({ limit: "2mb" }));
app.use("/api", rateLimit({ windowMs: 60 * 1000, limit: 1500, message: { success: false, message: "Too many requests. Try again in a minute." } }));

app.get("/health", (_req, res) => res.json({ ok: true }));
app.use("/api/public", publicRoutes);
app.use("/api", baseRoutes);
app.use("/api", verifyToken, productRoutes);
app.use((_req, res) => res.status(404).json({ success: false, message: "Not found" }));
app.use((err: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (!err.status || err.status >= 500) console.error(err);
  res.status(err.status || 500).json({ success: false, message: err.status === 413 ? "The request is too large" : "Could not read the request" });
});

// A failed promise nobody was waiting for must not stop the server for everyone.
process.on("unhandledRejection", (err) => console.error("[unhandled]", err));

startJobs();
const port = Number(process.env.PORT) || 5101;
app.listen(port, () => console.log(`RetelFlow Campus API on http://localhost:${port}`));
