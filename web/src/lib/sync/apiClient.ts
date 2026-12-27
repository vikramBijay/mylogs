import { getApiUrl } from "@/lib/config/apiBase";
import { getNativeAuthHeaders } from "@/lib/config/nativeSession";
import type { ApiEnvelope } from "@/types/auth";
import type { PhotoAsset } from "@/types/mylog";

export class CloudApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CloudApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(getApiUrl(path), {
    credentials: "include",
    cache: "no-store",
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...getNativeAuthHeaders(),
      ...(init.headers ?? {}),
    },
  });

  let payload: ApiEnvelope<T> | null = null;
  try {
    payload = (await response.json()) as ApiEnvelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || !payload.ok) {
    const code = payload && !payload.ok ? payload.error.code : "REQUEST_FAILED";
    const message =
      payload && !payload.ok ? payload.error.message : `Request failed (${response.status}).`;
    throw new CloudApiError(response.status, code, message);
  }

  return payload.data;
}

export interface RemoteProfile {
  name: string;
  bio: string;
  avatar: PhotoAsset | null;
  version: number;
  updatedAt: string;
}

export interface RemotePost {
  clientId: string;
  caption: string;
  originalUploadDate: string;
  photos: PhotoAsset[];
  deletedAt: string | null;
  version: number;
  updatedAt: string;
}

export interface SignedUpload {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  publicId: string;
  overwrite: "true";
  signature: string;
  uploadUrl: string;
}

export interface SyncDeltaResponse {
  serverTime: string;
  profile: RemoteProfile;
  posts: RemotePost[];
}

export const cloudApi = {
  signUpload(body: {
    scope: "avatar" | "post";
    postClientId?: string;
    photoClientId: string;
  }): Promise<{ upload: SignedUpload }> {
    return requestJson<{ upload: SignedUpload }>("/api/uploads/sign", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  updateProfile(body: {
    opId: string;
    name?: string;
    bio?: string;
    avatar?: PhotoAsset | null;
  }): Promise<{ profile: RemoteProfile }> {
    return requestJson<{ profile: RemoteProfile }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  upsertPost(body: {
    opId: string;
    clientId: string;
    caption: string;
    originalUploadDate: string;
    photos: PhotoAsset[];
  }): Promise<{ post: RemotePost }> {
    return requestJson<{ post: RemotePost }>("/api/posts", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  updatePostCaption(
    clientId: string,
    body: { opId: string; caption: string }
  ): Promise<{ post: RemotePost }> {
    return requestJson<{ post: RemotePost }>(
      `/api/posts/${encodeURIComponent(clientId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      }
    );
  },

  deletePost(
    clientId: string,
    opId: string
  ): Promise<{ deleted: true; clientId: string }> {
    return requestJson<{ deleted: true; clientId: string }>(
      `/api/posts/${encodeURIComponent(clientId)}?opId=${encodeURIComponent(opId)}`,
      { method: "DELETE" }
    );
  },

  pullSyncDelta(since: string | null): Promise<SyncDeltaResponse> {
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    return requestJson<SyncDeltaResponse>(`/api/sync${query}`, { method: "GET" });
  },
};

export async function uploadOriginalToCloudinary(
  signed: SignedUpload,
  blob: Blob,
  photoMeta: {
    clientId: string;
    originalFilename: string;
    mimeType: string;
    width: number;
    height: number;
  }
): Promise<PhotoAsset> {
  const form = new FormData();
  form.append("file", blob, photoMeta.originalFilename);
  form.append("api_key", signed.apiKey);
  form.append("timestamp", String(signed.timestamp));
  form.append("public_id", signed.publicId);
  form.append("overwrite", signed.overwrite);
  form.append("signature", signed.signature);

  const response = await fetch(signed.uploadUrl, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    throw new CloudApiError(
      response.status,
      "CLOUDINARY_UPLOAD_FAILED",
      "Image upload to cloud storage failed."
    );
  }

  const uploaded = (await response.json()) as {
    public_id: string;
    secure_url: string;
    format: string;
    bytes: number;
    width: number;
    height: number;
  };

  return {
    clientId: photoMeta.clientId,
    cloudinaryPublicId: uploaded.public_id,
    originalUrl: uploaded.secure_url,
    format: uploaded.format || photoMeta.mimeType.split("/")[1] || "jpg",
    mimeType: photoMeta.mimeType,
    bytes: uploaded.bytes || blob.size,
    width: uploaded.width || photoMeta.width,
    height: uploaded.height || photoMeta.height,
    originalFilename: photoMeta.originalFilename,
  };
}
