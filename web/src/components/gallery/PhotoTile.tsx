"use client";

import { useResolvedImageUrl } from "@/hooks/useResolvedImageUrl";
import { IMAGE_WIDTHS } from "@/lib/images/cloudinary";
import { originalBlobKey, thumbnailBlobKey } from "@/lib/sync/engine";
import type { LocalPost } from "@/types/mylog";

interface PhotoTileProps {
  post: LocalPost;
  onSelect: (post: LocalPost) => void;
}

export function PhotoTile({ post, onSelect }: PhotoTileProps) {
  const coverPhoto = post.photos[0] ?? null;

  const src = useResolvedImageUrl({
    photo: coverPhoto,
    localOptimizedKey: coverPhoto
      ? thumbnailBlobKey(post.clientId, coverPhoto.clientId)
      : null,
    localOriginalKey: coverPhoto
      ? originalBlobKey(post.clientId, coverPhoto.clientId)
      : null,
    maxWidth: IMAGE_WIDTHS.thumb,
    cacheOnFetch: true,
    entity: "post",
    entityId: post.clientId,
    variant: "thumb_480",
  });

  const syncDotClass =
    post.syncStatus === "failed"
      ? "bg-rose-400"
      : post.syncStatus === "pending" || post.syncStatus === "syncing"
        ? "bg-[var(--color-sea-cyan)]"
        : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(post)}
      aria-label={post.caption || "Open photo memory"}
      className="relative aspect-square w-full overflow-hidden bg-[#061220]/70 transition-opacity active:opacity-80"
    >
      {src ? (
        <img
          src={src}
          alt={post.caption || coverPhoto?.originalFilename || "Photo memory"}
          loading="lazy"
          decoding="async"
          className="block h-full w-full object-cover"
        />
      ) : (
        <div className="h-full w-full bg-[#071628]/60" />
      )}

      {syncDotClass && (
        <span
          title={
            post.syncStatus === "failed"
              ? post.lastError || "Retry pending"
              : "Pending cloud sync"
          }
          className={`pointer-events-none absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${syncDotClass} shadow-[0_0_0_1.5px_rgba(2,6,13,0.75)]`}
        />
      )}
    </button>
  );
}
