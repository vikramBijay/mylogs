import crypto from "node:crypto";
import type { AppConfig } from "../config/env.js";
import { ApiError } from "../utils/apiError.js";

export interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  publicId: string;
  overwrite: "true";
  signature: string;
  uploadUrl: string;
}

export interface AssetDestroyService {
  destroyAsset(publicId: string): Promise<"ok" | "not found">;
}

export class CloudinaryService implements AssetDestroyService {
  private readonly config: AppConfig;

  constructor(config: AppConfig) {
    this.config = config;
  }

  public isConfigured(): boolean {
    const { cloudName, apiKey, apiSecret } = this.config.cloudinary;
    return Boolean(cloudName && apiKey && apiSecret);
  }

  public ensureConfigured(): void {
    if (!this.isConfigured()) {
      throw new ApiError(
        503,
        "CLOUDINARY_NOT_CONFIGURED",
        "Image storage is not configured on the server yet."
      );
    }
  }

  public signParameters(params: Record<string, string | number>): string {
    const toSign = Object.keys(params)
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join("&");
    return crypto
      .createHash("sha1")
      .update(`${toSign}${this.config.cloudinary.apiSecret}`, "utf8")
      .digest("hex");
  }

  public createSignedUpload(options: {
    scope: "avatar" | "post";
    postClientId?: string;
    photoClientId: string;
  }): SignedUploadParams {
    this.ensureConfigured();

    if (options.scope === "post" && !options.postClientId) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "postClientId is required for post photo uploads."
      );
    }

    const publicId =
      options.scope === "avatar"
        ? `mylog/profile/${options.photoClientId}`
        : `mylog/posts/${options.postClientId}/${options.photoClientId}`;

    const timestamp = Math.floor(Date.now() / 1000);
    const overwrite = "true" as const;

    // Preserves the untouched original upload (no eager destructive transforms).
    const signature = this.signParameters({
      overwrite,
      public_id: publicId,
      timestamp,
    });

    return {
      cloudName: this.config.cloudinary.cloudName,
      apiKey: this.config.cloudinary.apiKey,
      timestamp,
      publicId,
      overwrite,
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        this.config.cloudinary.cloudName
      )}/image/upload`,
    };
  }

  public async destroyAsset(publicId: string): Promise<"ok" | "not found"> {
    if (!this.isConfigured()) {
      return "not found";
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = this.signParameters({
      invalidate: "true",
      public_id: publicId,
      timestamp,
    });

    const body = new URLSearchParams({
      public_id: publicId,
      timestamp: String(timestamp),
      invalidate: "true",
      api_key: this.config.cloudinary.apiKey,
      signature,
    });

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(
        this.config.cloudinary.cloudName
      )}/image/destroy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    );

    if (!response.ok) {
      throw new ApiError(
        502,
        "CLOUDINARY_DELETE_FAILED",
        "Failed to remove image asset from cloud storage."
      );
    }

    const payload = (await response.json()) as { result?: string };
    return payload.result === "ok" ? "ok" : "not found";
  }
}
