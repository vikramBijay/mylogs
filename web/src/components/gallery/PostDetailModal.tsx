"use client";

import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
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
  IMAGE_WIDTHS,
  buildOriginalDownloadUrl,
  triggerBlobDownload,
} from "@/lib/images/cloudinary";
import { indexedDbStorage } from "@/lib/storage/indexeddb";
import {
  fullImageBlobKey,
  originalBlobKey,
  thumbnailBlobKey,
} from "@/lib/sync/engine";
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
  const [mounted, setMounted] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [editing, setEditing] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setActiveIndex(0);
    setEditing(false);
    setConfirmingDelete(false);
    setCaptionDraft(post?.caption ?? "");
  }, [post?.clientId, post?.caption]);

  const currentPhoto = post?.photos[activeIndex] ?? post?.photos[0] ?? null;

  // Full-screen viewer uses w_1600 (cached on demand); falls back to cached w_480 while loading or offline.
  // Original downloads remain strictly separate via originalBlobKey / buildOriginalDownloadUrl.
  const displayUrl = useResolvedImageUrl({
    photo: currentPhoto,
    localOptimizedKey:
      post && currentPhoto
        ? fullImageBlobKey(post.clientId, currentPhoto.clientId)
        : null,
    localOriginalKey:
      post && currentPhoto
        ? originalBlobKey(post.clientId, currentPhoto.clientId)
        : null,
    fallbackLocalKey:
      post && currentPhoto
        ? thumbnailBlobKey(post.clientId, currentPhoto.clientId)
        : null,
    maxWidth: IMAGE_WIDTHS.full,
    cacheOnFetch: true,
    entity: "post",
    entityId: post?.clientId ?? "",
    variant: "full_1600",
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

  if (!mounted) {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {post && currentPhoto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          role="dialog"
          aria-modal="true"
          aria-label="Photo post"
          className="fixed inset-0 z-[70] flex flex-col overflow-y-auto bg-[#02060d]"
          style={{
            paddingTop: "env(safe-area-inset-top)",
            paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))",
          }}
        >
          {/* Ambient blurred backdrop wash */}
          {displayUrl && (
            <img
              src={displayUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 h-full w-full scale-110 object-cover opacity-14 blur-3xl"
            />
          )}

          {/* Minimal top bar: title left, close right */}
          <div className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#02060d]/72 px-4 backdrop-blur-md">
            <span className="font-serif text-[1.1rem] tracking-[0.06em] text-[var(--color-foam)]/88">
              Memory
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close post"
              className="-mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--color-foam)]/90 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)]"
            >
              <X className="h-5 w-5" strokeWidth={1.7} />
            </button>
          </div>

          {/* Instagram-style vertical flow: Image -> Action Bar -> Caption -> Date */}
          <motion.article
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 mx-auto flex w-full max-w-2xl flex-col"
          >
            {/* 1. Primary Image */}
            <div className="relative flex w-full items-center justify-center bg-[#010409]">
              {displayUrl ? (
                <img
                  src={displayUrl}
                  alt={post.caption || currentPhoto.originalFilename}
                  className="max-h-[68dvh] w-full object-contain"
                />
              ) : (
                <div className="aspect-square w-full bg-[#061220]" />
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
                    className="absolute left-2.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#030812]/70 text-[var(--color-foam)]/90 backdrop-blur-md transition-colors active:bg-[#030812]"
                  >
                    <ChevronLeft className="h-5 w-5" strokeWidth={1.65} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next photo"
                    onClick={() =>
                      setActiveIndex((prev) => (prev + 1) % post.photos.length)
                    }
                    className="absolute right-2.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#030812]/70 text-[var(--color-foam)]/90 backdrop-blur-md transition-colors active:bg-[#030812]"
                  >
                    <ChevronRight className="h-5 w-5" strokeWidth={1.65} />
                  </button>
                </>
              )}
            </div>

            {/* 2. Carousel dots (when multiple photos) */}
            {post.photos.length > 1 && (
              <div className="flex items-center justify-center gap-1.5 pt-3">
                {post.photos.map((photo, index) => (
                  <button
                    key={photo.clientId}
                    type="button"
                    aria-label={`View photo ${index + 1}`}
                    onClick={() => setActiveIndex(index)}
                    className={`h-1.5 rounded-full transition-all ${
                      index === activeIndex
                        ? "w-4 bg-[var(--color-sea-cyan)]"
                        : "w-1.5 bg-[var(--color-mist)]/40"
                    }`}
                  />
                ))}
              </div>
            )}

            {/* 3. Instagram-style Action Row directly beneath the image: Download · Edit · Delete */}
            <div className="flex items-center justify-between px-3 py-2 sm:px-4">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void handleDownloadOriginal()}
                  disabled={downloading}
                  aria-label="Download original"
                  title="Download original"
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] text-[var(--color-foam)]/92 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)] disabled:opacity-50"
                >
                  <Download className="h-[1.2rem] w-[1.2rem]" strokeWidth={1.65} />
                  <span>{downloading ? "Saving…" : "Download"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setCaptionDraft(post.caption);
                    setEditing(true);
                  }}
                  aria-label="Edit caption"
                  title="Edit caption"
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] text-[var(--color-foam)]/88 transition-colors active:bg-white/10 hover:text-[var(--color-foam)]"
                >
                  <Pencil className="h-[1.12rem] w-[1.12rem]" strokeWidth={1.65} />
                  <span>Edit</span>
                </button>
              </div>

              {confirmingDelete ? (
                <div className="flex items-center gap-2 text-[0.8125rem]">
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    className="min-h-[2.75rem] px-2 font-medium text-rose-300 transition-opacity active:opacity-70"
                  >
                    Confirm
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
                  aria-label="Delete post"
                  title="Delete post"
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] text-[var(--color-mist)] transition-colors active:bg-white/10 hover:text-rose-300"
                >
                  <Trash2 className="h-[1.12rem] w-[1.12rem]" strokeWidth={1.65} />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {/* 4. Caption & Upload Date (Instagram-style footer below action row) */}
            <div className="px-4 pb-6 pt-1 sm:px-5">
              {editing ? (
                <form onSubmit={handleSaveCaption} className="space-y-3">
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={captionDraft}
                    onChange={(e) => setCaptionDraft(e.target.value)}
                    aria-label="Edit description"
                    placeholder="Write a description…"
                    autoFocus
                    className="w-full resize-none rounded-lg border border-white/[0.14] bg-[#06111e]/85 px-3.5 py-2.5 text-base leading-relaxed text-[#f4f9fd] placeholder:text-[var(--color-slate-dim)] focus:border-[var(--color-sea-cyan)] focus:outline-none"
                  />
                  <div className="flex items-center gap-4 text-[0.875rem]">
                    <button
                      type="submit"
                      className="min-h-[2.75rem] rounded-full border border-[var(--color-sea-cyan)]/45 bg-[var(--color-sea-cyan-soft)] px-5 font-medium text-[#f4f9fd] active:opacity-75"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCaptionDraft(post.caption);
                        setEditing(false);
                      }}
                      className="min-h-[2.75rem] px-2 text-[var(--color-mist)] hover:text-[#f4f9fd]"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {post.caption && (
                    <p className="whitespace-pre-wrap text-[0.95rem] leading-relaxed text-[#f4f9fd]/95">
                      {post.caption}
                    </p>
                  )}
                  <time
                    dateTime={post.originalUploadDate}
                    className="mt-2.5 block text-[0.75rem] tracking-[0.02em] text-[var(--color-mist)]/72"
                  >
                    {formatUploadDate(post.originalUploadDate)}
                  </time>
                </>
              )}
            </div>
          </motion.article>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
