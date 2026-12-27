"use client";

import { motion } from "framer-motion";
import { useResolvedImageUrl } from "@/hooks/useResolvedImageUrl";
import { optimizedBlobKey, originalBlobKey } from "@/lib/sync/engine";
import type { LocalPost } from "@/types/mylog";

interface PhotoTileProps {
  post: LocalPost;
  index: number;
  onSelect: (post: LocalPost) => void;
}

export function PhotoTile({ post, index, onSelect }: PhotoTileProps) {
  const coverPhoto = post.photos[0] ?? null;

  const src = useResolvedImageUrl({
    photo: coverPhoto,
    localOptimizedKey: coverPhoto
      ? optimizedBlobKey(post.clientId, coverPhoto.clientId)
      : null,
    localOriginalKey: coverPhoto
      ? originalBlobKey(post.clientId, coverPhoto.clientId)
      : null,
    maxWidth: 840,
  });

  const syncDotClass =
    post.syncStatus === "failed"
      ? "bg-rose-400"
      : post.syncStatus === "pending" || post.syncStatus === "syncing"
        ? "bg-[var(--color-sea-cyan)]"
        : null;

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(post)}
      whileTap={{ scale: 0.975 }}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.45,
        delay: Math.min(index * 0.05, 0.3),
        ease: [0.22, 1, 0.36, 1],
      }}
      aria-label={post.caption || "Open photo memory"}
      className="group relative aspect-[4/5] w-full overflow-hidden rounded-[6px] bg-[#061220]/70 text-left shadow-[0_14px_38px_rgba(0,0,0,0.45)] ring-1 ring-white/[0.09] transition-shadow duration-300 hover:ring-[var(--color-sea-cyan)]/35 sm:rounded-[8px]"
    >
      {src ? (
        <img
          src={src}
          alt={post.caption || coverPhoto?.originalFilename || "Photo memory"}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.045]"
        />
      ) : (
        <div className="h-full w-full bg-[#071628]/60" />
      )}

      {/* Subtle top glass sheen + bottom caption legibility scrim */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.06] via-transparent to-[#020812]/58 opacity-85 transition-opacity duration-300 group-hover:opacity-100" />

      {post.caption && (
        <p className="pointer-events-none absolute inset-x-2.5 bottom-2.5 line-clamp-1 font-serif text-[0.9rem] tracking-[0.01em] text-[var(--color-foam)]/88 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] sm:inset-x-3 sm:bottom-3 sm:text-[0.95rem]">
          {post.caption}
        </p>
      )}

      {syncDotClass && (
        <span
          title={
            post.syncStatus === "failed"
              ? post.lastError || "Retry pending"
              : "Pending cloud sync"
          }
          className={`pointer-events-none absolute right-2.5 top-2.5 h-2 w-2 rounded-full ${syncDotClass} shadow-[0_0_0_2px_rgba(2,6,13,0.65)]`}
        />
      )}
    </motion.button>
  );
}
