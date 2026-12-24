import { Router } from "express";
import * as partA from "./part-a";
import * as partB from "./part-b";

/** Mounted at /api/public, without a login. */
export const publicRoutes = Router().use(partA.publicRouter, partB.publicRouter);

/** Mounted at /api, after verifyToken. */
export default Router().use(partA.router, partB.router);
