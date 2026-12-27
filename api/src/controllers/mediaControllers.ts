import type { Request, Response } from "express";
import type { ProfileService } from "../services/profileService.js";
import type { PostService } from "../services/postService.js";
import type { CloudinaryService } from "../services/cloudinaryService.js";
import {
  deletePostQuerySchema,
  safeIdSchema,
  syncQuerySchema,
  updatePostSchema,
  updateProfileSchema,
  uploadSignSchema,
  upsertPostSchema,
} from "../validators/mediaValidator.js";
import { ApiError } from "../utils/apiError.js";
import { sendSuccess } from "../utils/response.js";

export function createProfileController(profileService: ProfileService) {
  return {
    async get(_req: Request, res: Response): Promise<void> {
      const profile = await profileService.getProfile();
      sendSuccess(res, { profile });
    },
    async update(req: Request, res: Response): Promise<void> {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid profile update payload."
        );
      }
      const profile = await profileService.updateProfile(parsed.data);
      sendSuccess(res, { profile });
    },
  };
}

export function createPostController(postService: PostService) {
  return {
    async list(_req: Request, res: Response): Promise<void> {
      const posts = await postService.listPosts();
      sendSuccess(res, { posts });
    },
    async upsert(req: Request, res: Response): Promise<void> {
      const parsed = upsertPostSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid post payload."
        );
      }
      const post = await postService.upsertPost(parsed.data);
      sendSuccess(res, { post }, 201);
    },
    async update(req: Request, res: Response): Promise<void> {
      const clientIdParsed = safeIdSchema.safeParse(req.params.clientId);
      if (!clientIdParsed.success) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid post identifier.");
      }
      const parsed = updatePostSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid caption update."
        );
      }
      const post = await postService.updateCaption(
        clientIdParsed.data,
        parsed.data.caption,
        parsed.data.opId
      );
      sendSuccess(res, { post });
    },
    async remove(req: Request, res: Response): Promise<void> {
      const clientIdParsed = safeIdSchema.safeParse(req.params.clientId);
      if (!clientIdParsed.success) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid post identifier.");
      }
      const queryParsed = deletePostQuerySchema.safeParse(req.query);
      const opId = queryParsed.success ? queryParsed.data.opId : undefined;
      const result = await postService.deletePost(clientIdParsed.data, opId);
      sendSuccess(res, result);
    },
  };
}

export function createUploadController(cloudinaryService: CloudinaryService) {
  return {
    async sign(req: Request, res: Response): Promise<void> {
      const parsed = uploadSignSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message ?? "Invalid upload signature request."
        );
      }
      const signed = cloudinaryService.createSignedUpload(parsed.data);
      sendSuccess(res, { upload: signed });
    },
  };
}

export function createSyncController(
  profileService: ProfileService,
  postService: PostService
) {
  return {
    async delta(req: Request, res: Response): Promise<void> {
      const parsed = syncQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new ApiError(400, "VALIDATION_ERROR", "Invalid sync timestamp.");
      }
      const since = parsed.data.since ? new Date(parsed.data.since) : null;
      const [profile, posts] = await Promise.all([
        profileService.getProfile(),
        postService.listUpdatedSince(since),
      ]);
      sendSuccess(res, {
        serverTime: new Date().toISOString(),
        profile,
        posts,
      });
    },
  };
}
