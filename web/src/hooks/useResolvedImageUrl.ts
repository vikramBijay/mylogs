"use client";

import { useEffect, useState } from "react";
import { buildOptimizedImageUrl } from "@/lib/images/cloudinary";
import { indexedDbStorage } from "@/lib/storage/indexeddb";
import type { PhotoAsset } from "@/types/mylog";

export function useResolvedImageUrl(options: {
  photo: PhotoAsset | null;
  localOptimizedKey: string | null;
  localOriginalKey: string | null;
  maxWidth?: number;
}): string | null {
  const { photo, localOptimizedKey, localOriginalKey, maxWidth = 960 } = options;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) {
      setUrl(null);
      return;
    }

    let active = true;
    let createdObjectUrl: string | null = null;

    const resolve = async () => {
      try {
        // 1. Cached optimized display blob (offline-first, zero cloud call)
        if (localOptimizedKey) {
          const optRecord = await indexedDbStorage.getMediaBlob(localOptimizedKey);
          if (optRecord && active) {
            createdObjectUrl = URL.createObjectURL(optRecord.blob);
            setUrl(createdObjectUrl);
            return;
          }
        }

        // 2. Pending local original blob (created offline or not yet uploaded)
        if (localOriginalKey) {
          const origRecord = await indexedDbStorage.getMediaBlob(localOriginalKey);
          if (origRecord && active) {
            createdObjectUrl = URL.createObjectURL(origRecord.blob);
            setUrl(createdObjectUrl);
            return;
          }
        }
      } catch {
        // Fall through to remote Cloudinary optimized URL
      }

      if (active) {
        const remote = buildOptimizedImageUrl(photo, maxWidth);
        setUrl(remote || null);
      }
    };

    void resolve();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [photo, localOptimizedKey, localOriginalKey, maxWidth]);

  return url;
}
