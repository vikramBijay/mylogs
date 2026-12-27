import { Router } from "express";
import type { createAuthController } from "../controllers/authController.js";

export function createAuthRouter(controller: ReturnType<typeof createAuthController>): Router {
  const router = Router();

  router.post("/login", controller.login);
  router.post("/logout", controller.logout);
  router.get("/session", controller.getSession);

  return router;
}
