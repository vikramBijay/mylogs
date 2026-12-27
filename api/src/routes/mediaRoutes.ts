import { Router, type RequestHandler } from "express";
import type {
  createPostController,
  createProfileController,
  createSyncController,
  createUploadController,
} from "../controllers/mediaControllers.js";

export function createProfileRouter(
  requireOwnerSession: RequestHandler,
  controller: ReturnType<typeof createProfileController>
): Router {
  const router = Router();
  router.use(requireOwnerSession);
  router.get("/", controller.get);
  router.patch("/", controller.update);
  return router;
}

export function createPostRouter(
  requireOwnerSession: RequestHandler,
  controller: ReturnType<typeof createPostController>
): Router {
  const router = Router();
  router.use(requireOwnerSession);
  router.get("/", controller.list);
  router.post("/", controller.upsert);
  router.patch("/:clientId", controller.update);
  router.delete("/:clientId", controller.remove);
  return router;
}

export function createUploadRouter(
  requireOwnerSession: RequestHandler,
  controller: ReturnType<typeof createUploadController>
): Router {
  const router = Router();
  router.use(requireOwnerSession);
  router.post("/sign", controller.sign);
  return router;
}

export function createSyncRouter(
  requireOwnerSession: RequestHandler,
  controller: ReturnType<typeof createSyncController>
): Router {
  const router = Router();
  router.use(requireOwnerSession);
  router.get("/", controller.delta);
  return router;
}
