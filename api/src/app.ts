import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import type { AppConfig } from "./config/env.js";
import { createAuthController } from "./controllers/authController.js";
import {
  createPostController,
  createProfileController,
  createSyncController,
  createUploadController,
} from "./controllers/mediaControllers.js";
import { createCsrfOriginGuard } from "./middleware/csrfOrigin.js";
import { createErrorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createRequireOwnerSession } from "./middleware/requireOwnerSession.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createHealthRouter } from "./routes/healthRoutes.js";
import {
  createPostRouter,
  createProfileRouter,
  createSyncRouter,
  createUploadRouter,
} from "./routes/mediaRoutes.js";
import {
  AuthService,
  createMongoSessionRepository,
  type SessionRepository,
} from "./services/authService.js";
import {
  CloudinaryService,
  type AssetDestroyService,
} from "./services/cloudinaryService.js";
import {
  LoginRateLimiter,
  createMongoLoginAttemptRepository,
  type LoginAttemptRepository,
} from "./services/loginRateLimiter.js";
import {
  PostService,
  createMongoPostRepository,
  type PostRepository,
} from "./services/postService.js";
import {
  ProfileService,
  createMongoProfileRepository,
  type ProfileRepository,
} from "./services/profileService.js";
import { ApiError } from "./utils/apiError.js";

export interface AppDependencies {
  sessionRepository?: SessionRepository;
  loginAttemptRepository?: LoginAttemptRepository;
  profileRepository?: ProfileRepository;
  postRepository?: PostRepository;
  assetDestroyService?: AssetDestroyService;
}

export function createApp(config: AppConfig, deps: AppDependencies = {}): Express {
  const app = express();

  // Required on Vercel / reverse proxies so req.ip and Secure cookies behave properly.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  const allowedOrigins = new Set(config.allowedOrigins);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, "");
        if (allowedOrigins.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(
          new ApiError(403, "CORS_DENIED", "Origin is not allowed by CORS policy.")
        );
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Mylog-Client"],
    })
  );

  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(createCsrfOriginGuard(config));

  const sessionRepository =
    deps.sessionRepository ?? createMongoSessionRepository(config.mongoUri);
  const loginAttemptRepository =
    deps.loginAttemptRepository ?? createMongoLoginAttemptRepository(config.mongoUri);
  const profileRepository =
    deps.profileRepository ?? createMongoProfileRepository(config.mongoUri);
  const postRepository =
    deps.postRepository ?? createMongoPostRepository(config.mongoUri);

  const cloudinaryService = new CloudinaryService(config);
  const assetDestroy = deps.assetDestroyService ?? cloudinaryService;

  const authService = new AuthService(config, sessionRepository);
  const rateLimiter = new LoginRateLimiter(config, loginAttemptRepository);
  const profileService = new ProfileService(profileRepository, assetDestroy);
  const postService = new PostService(postRepository, assetDestroy);

  const authController = createAuthController(config, authService, rateLimiter);
  const profileController = createProfileController(profileService);
  const postController = createPostController(postService);
  const uploadController = createUploadController(cloudinaryService);
  const syncController = createSyncController(profileService, postService);

  const requireOwnerSession = createRequireOwnerSession(config, authService);

  app.use("/api/health", createHealthRouter(config));
  app.use("/api/auth", createAuthRouter(authController));

  // Protected cloud-backed routes (require valid fixed-owner HTTP-only session cookie)
  app.use("/api/profile", createProfileRouter(requireOwnerSession, profileController));
  app.use("/api/posts", createPostRouter(requireOwnerSession, postController));
  app.use("/api/uploads", createUploadRouter(requireOwnerSession, uploadController));
  app.use("/api/sync", createSyncRouter(requireOwnerSession, syncController));

  app.use(notFoundHandler);
  app.use(createErrorHandler(config));

  return app;
}
