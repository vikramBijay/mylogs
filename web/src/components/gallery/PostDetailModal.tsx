"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useResolvedImageUrl } from "@/hooks/useResolvedImageUrl";
import {
  buildOriginalDownloadUrl,
  triggerBlobDownload,
} from "@/lib/images/cloudinary";
import { indexedDbStorage } from "@/lib/storage/indexeddb";
import { optimizedBlobKey, originalBlobKey } from "@/lib/sync/engine";
import type { LocalPost } from "@/types/mylog";

interface PostDetailModalProps {
  post: LocalPost | null;
  onClose: () => void;
  onEditCaption: (clientId: string, caption: string) => Promise<void>;
  onDelete: (post: LocalPost) => Promise<void>;
}

function formatUploadDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PostDetailModal({
  post,
  onClose,
  onEditCaption,
  onDelete,
}: PostDetailModalProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
    setEditing(false);
    setConfirmingDelete(false);
    setCaptionDraft(post?.caption ?? "");
  }, [post?.clientId, post?.caption]);

  const currentPhoto = post?.photos[activeIndex] ?? post?.photos[0] ?? null;

  const displayUrl = useResolvedImageUrl({
    photo: currentPhoto,
    localOptimizedKey:
      post && currentPhoto
        ? optimizedBlobKey(post.clientId, currentPhoto.clientId)
        : null,
    localOriginalKey:
      post && currentPhoto
        ? originalBlobKey(post.clientId, currentPhoto.clientId)
        : null,
    maxWidth: 2000,
  });

  useEffect(() => {
    if (!post) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowRight" && post.photos.length > 1) {
        setActiveIndex((prev) => (prev + 1) % post.photos.length);
      } else if (event.key === "ArrowLeft" && post.photos.length > 1) {
        setActiveIndex((prev) => (prev - 1 + post.photos.length) % post.photos.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [post, onClose]);

  const handleSaveCaption = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!post) {
      return;
    }
    await onEditCaption(post.clientId, captionDraft);
    setEditing(false);
  };

  const handleDownloadOriginal = async () => {
    if (!post || !currentPhoto || downloading) {
      return;
    }
    setDownloading(true);
    try {
      const localOriginal = await indexedDbStorage.getMediaBlob(
        originalBlobKey(post.clientId, currentPhoto.clientId)
      );
      if (localOriginal) {
        triggerBlobDownload(localOriginal.blob, currentPhoto.originalFilename);
        return;
      }

      const downloadUrl = buildOriginalDownloadUrl(currentPhoto);
      if (downloadUrl) {
        const anchor = document.createElement("a");
        anchor.href = downloadUrl;
        anchor.download = currentPhoto.originalFilename;
        anchor.rel = "noopener noreferrer";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    if (!post) {
      return;
    }
    await onDelete(post);
    onClose();
  };

  return (
    <AnimatePresence>
      {post && currentPhoto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="Full-screen photo memory"
          className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#02060d]"
        >
          {/* Cinematic ambient color wash derived from the open photograph */}
          {displayUrl && (
            <img
              src={displayUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-22 blur-3xl"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[#02060d]/58"
          />

          {/* Floating top bar */}
          <div
            className="pointer-events-none fixed inset-x-0 top-0 z-20 flex min-h-14 items-center justify-between bg-gradient-to-b from-[#02060d]/88 via-[#02060d]/45 to-transparent px-3 sm:px-8"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <time
              dateTime={post.originalUploadDate}
              className="pointer-events-auto pl-1 text-[0.8125rem] tracking-[0.02em] text-[var(--color-foam)]/82"
            >
              {formatUploadDate(post.originalUploadDate)}
            </time>

            <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadOriginal()}
                disabled={downloading}
                aria-label="Download original"
                title="Download original"
                className="inline-flex h-11 min-w-[2.75rem] items-center justify-center gap-1.5 rounded-full px-2 text-[0.8125rem] text-[var(--color-foam)]/88 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)] disabled:opacity-50"
              >
                <Download className="h-[1.15rem] w-[1.15rem]" strokeWidth={1.6} />
                <span className="hidden sm:inline">
                  {downloading ? "Preparing…" : "Original"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCaptionDraft(post.caption);
                  setEditing(true);
                }}
                aria-label="Edit description"
                title="Edit description"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-foam)]/88 transition-colors active:bg-white/10 hover:text-[var(--color-foam)]"
              >
                <Pencil className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.6} />
              </button>

              {confirmingDelete ? (
                <div className="flex items-center gap-1 px-1 text-[0.8125rem]">
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    className="min-h-[2.75rem] px-2 font-medium text-rose-300 transition-opacity active:opacity-70"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="min-h-[2.75rem] px-2 text-[var(--color-mist)] hover:text-[var(--color-foam)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  aria-label="Delete memory"
                  title="Delete memory"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-foam)]/88 transition-colors active:bg-white/10 hover:text-rose-300"
                >
                  <Trash2 className="h-[1.1rem] w-[1.1rem]" strokeWidth={1.6} />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Close viewer"
                title="Close"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-foam)]/92 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)]"
              >
                <X className="h-5 w-5" strokeWidth={1.6} />
              </button>
            </div>
          </div>

          {/* Full-screen photo stage */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex h-full w-full items-center justify-center px-3 py-16 sm:px-14"
          >
            {displayUrl && (
              <img
                src={displayUrl}
                alt={post.caption || currentPhoto.originalFilename}
                className="max-h-full max-w-full rounded-[6px] object-contain shadow-[0_28px_90px_rgba(0,0,0,0.72)] ring-1 ring-white/10"
              />
            )}

            {post.photos.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() =>
                    setActiveIndex(
                      (prev) => (prev - 1 + post.photos.length) % post.photos.length
                    )
                  }
                  className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-[#040a14]/70 p-2.5 text-[var(--color-foam)]/90 backdrop-blur-md transition-colors hover:bg-[#040a14] sm:left-6"
                >
                  <ChevronLeft className="h-5 w-5" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() =>
                    setActiveIndex((prev) => (prev + 1) % post.photos.length)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-[#040a14]/70 p-2.5 text-[var(--color-foam)]/90 backdrop-blur-md transition-colors hover:bg-[#040a14] sm:right-6"
                >
                  <ChevronRight className="h-5 w-5" strokeWidth={1.6} />
                </button>
              </>
            )}
          </motion.div>

          {/* Floating bottom caption */}
          <div
            className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-3 bg-gradient-to-t from-[#02060d]/92 via-[#02060d]/55 to-transparent px-5 pt-12 text-center sm:px-8"
            style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
          >
            {post.photos.length > 1 && (
              <div className="pointer-events-auto flex items-center gap-1.5">
                {post.photos.map((photo, index) => (
                  <button
                    key={photo.clientId}
                    type="button"
                    aria-label={`View photo ${index + 1}`}
                    onClick={() => setActiveIndex(index)}
                    className={`h-1.5 rounded-full transition-all ${
                      index === activeIndex
                        ? "w-4 bg-[var(--color-sea-cyan)]"
                        : "w-1.5 bg-[var(--color-foam)]/40"
                    }`}
                  />
                ))}
              </div>
            )}

            {editing ? (
              <form
                onSubmit={handleSaveCaption}
                className="pointer-events-auto w-full max-w-xl space-y-2.5"
              >
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  aria-label="Edit description"
                  autoFocus
                  className="w-full resize-none border-b border-[var(--color-sea-cyan)]/60 bg-[#040a14]/80 px-3 py-2 text-center font-serif text-[1.15rem] leading-relaxed text-[var(--color-foam)] focus:border-[var(--color-sea-cyan)] focus:outline-none"
                />
                <div className="flex items-center justify-center gap-6 text-[0.875rem]">
                  <button
                    type="submit"
                    className="min-h-[2.75rem] px-3 font-medium text-[var(--color-sea-cyan)] transition-opacity active:opacity-70"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCaptionDraft(post.caption);
                      setEditing(false);
                    }}
                    className="min-h-[2.75rem] px-3 text-[var(--color-mist)] hover:text-[var(--color-foam)]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : post.caption ? (
              <p className="pointer-events-auto max-w-xl font-serif text-[1.15rem] leading-relaxed text-[var(--color-foam)]/92 sm:text-[1.25rem]">
                {post.caption}
              </p>
            ) : null}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
