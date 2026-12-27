import { Router, type RequestHandler } from "express";
import { sendError } from "../utils/response.js";

// Guards the Phase 2–4 cloud endpoints behind requireOwnerSession right from Phase 1
// so no profile, post, upload, or sync route can ever be exposed unauthenticated.
export function createProtectedPlaceholderRouter(
  requireOwnerSession: RequestHandler,
  resourceName: string,
  targetPhase: string
): Router {
  const router = Router();

  router.use(requireOwnerSession);
  router.use((_req, res) => {
    sendError(
      res,
      501,
      "NOT_IMPLEMENTED",
      `${resourceName} API is protected and scheduled for ${targetPhase}.`
    );
  });

  return router;
}
