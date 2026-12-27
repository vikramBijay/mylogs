import { Router } from "express";
import { getDatabaseState } from "../config/db.js";
import type { AppConfig } from "../config/env.js";
import { sendSuccess } from "../utils/response.js";

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    sendSuccess(res, {
      status: "ok",
      service: "mylog-api",
      phase: 1,
      database: config.isDatabaseConfigured ? getDatabaseState() : "unconfigured",
      authConfigured: config.isOwnerAuthConfigured,
    });
  });

  return router;
}
