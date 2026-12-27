"use client";

import { useEffect, useState } from "react";
import { IMAGE_WIDTHS, buildOptimizedImageUrl } from "@/lib/images/cloudinary";
import { indexedDbStorage } from "@/lib/storage/indexeddb";
import { mediaCacheManager } from "@/lib/sync/engine";
import type { MediaVariant, PhotoAsset } from "@/types/mylog";

export function useResolvedImageUrl(options: {
  photo: PhotoAsset | null;
  localOptimizedKey: string | null;
  localOriginalKey: string | null;
  fallbackLocalKey?: string | null;
  maxWidth?: number;
  cacheOnFetch?: boolean;
  entity?: "post" | "avatar";
  entityId?: string;
  variant?: Exclude<MediaVariant, "orig">;
}): string | null {
  const {
    photo,
    localOptimizedKey,
    localOriginalKey,
    fallbackLocalKey = null,
    maxWidth = IMAGE_WIDTHS.thumb,
    cacheOnFetch = false,
    entity = "post",
    entityId = "",
    variant = maxWidth >= IMAGE_WIDTHS.full ? "full_1600" : "thumb_480",
  } = options;
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) {
      setUrl(null);
      return;
    }

    let active = true;
    const createdUrls: string[] = [];

    const trackObjectUrl = (blob: Blob): string => {
      const next = URL.createObjectURL(blob);
      createdUrls.push(next);
      return next;
    };

    const resolve = async () => {
      try {
        // 1. Primary verified cached tier in local storage (offline-first, zero cloud call)
        if (localOptimizedKey) {
          const optRecord = await indexedDbStorage.getMediaBlob(localOptimizedKey);
          if (optRecord && optRecord.blob.size > 0 && active) {
            setUrl(trackObjectUrl(optRecord.blob));
            return;
          }
        }

        // 2. Unsynced local original blob (created offline or pending upload)
        if (localOriginalKey) {
          const origRecord = await indexedDbStorage.getMediaBlob(localOriginalKey);
          if (origRecord && origRecord.blob.size > 0 && active) {
            setUrl(trackObjectUrl(origRecord.blob));
            return;
          }
        }

        // 3. Optional secondary local cache fallback (e.g., show cached w_480 while w_1600 loads or offline)
        if (fallbackLocalKey) {
          const fallbackRecord = await indexedDbStorage.getMediaBlob(fallbackLocalKey);
          if (fallbackRecord && fallbackRecord.blob.size > 0 && active) {
            setUrl(trackObjectUrl(fallbackRecord.blob));
            if (
              !cacheOnFetch ||
              !photo.originalUrl ||
              (typeof navigator !== "undefined" && !navigator.onLine)
            ) {
              return;
            }
          }
        }
      } catch {
        // Fall through to remote Cloudinary optimized URL
      }

      if (!active) {
        return;
      }

      const remote = buildOptimizedImageUrl(photo, maxWidth);
      if (!remote) {
        return;
      }

      // 4. Route on-demand fetches through MediaCacheManager (single-flight + atomic media_index commit)
      if (
        cacheOnFetch &&
        localOptimizedKey &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        const cached = await mediaCacheManager.ensureCached(
          {
            key: localOptimizedKey,
            entity,
            entityId: entityId || (entity === "avatar" ? "owner" : photo.clientId),
            photo,
            variant,
            maxWidth,
          },
          { onDemand: true }
        );

        if (cached && active) {
          const stored = await indexedDbStorage.getMediaBlob(localOptimizedKey);
          if (stored && stored.blob.size > 0 && active) {
            setUrl(trackObjectUrl(stored.blob));
            return;
          }
        }
      }

      if (active) {
        setUrl((prev) => prev ?? remote);
      }
    };

    void resolve();

    return () => {
      active = false;
      for (const objectUrl of createdUrls) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [
    photo,
    localOptimizedKey,
    localOriginalKey,
    fallbackLocalKey,
    maxWidth,
    cacheOnFetch,
    entity,
    entityId,
    variant,
  ]);

  return url;
}
