"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Cloud, CloudOff, Loader2, LogOut, Pencil, Plus, RefreshCw, User, X } from "lucide-react";
import { useResolvedImageUrl } from "@/hooks/useResolvedImageUrl";
import { IMAGE_WIDTHS } from "@/lib/images/cloudinary";
import { avatarFullBlobKey, avatarOptimizedBlobKey } from "@/lib/sync/engine";
import type { CloudAuthState } from "@/types/auth";
import type { CloudSyncSnapshot, LocalProfile } from "@/types/mylog";

interface ProfileHeaderProps {
  profile: LocalProfile;
  auth: CloudAuthState;
  syncSnapshot: CloudSyncSnapshot;
  onUpdateInfo: (patch: { name?: string; bio?: string }) => Promise<void>;
  onUpdateAvatar: (file: File) => Promise<void>;
  onOpenComposer: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
  onSyncNow: () => Promise<void>;
}

export function ProfileHeader({
  profile,
  auth,
  syncSnapshot,
  onUpdateInfo,
  onUpdateAvatar,
  onOpenComposer,
  onOpenSignIn,
  onSignOut,
  onSyncNow,
}: ProfileHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cloudMenuRef = useRef<HTMLDivElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [cloudMenuOpen, setCloudMenuOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [bioDraft, setBioDraft] = useState(profile.bio);
  const [saving, setSaving] = useState(false);

  // Full-screen DP viewer fetches and caches w_1600 strictly on demand when opened.
  const avatarUrl = useResolvedImageUrl({
    photo: viewerOpen ? profile.avatar : null,
    localOptimizedKey: profile.avatar
      ? avatarFullBlobKey(profile.avatar.clientId)
      : null,
    localOriginalKey: profile.avatarPendingBlobKey,
    fallbackLocalKey: profile.avatar
      ? avatarOptimizedBlobKey(profile.avatar.clientId)
      : null,
    maxWidth: IMAGE_WIDTHS.full,
    cacheOnFetch: viewerOpen,
    entity: "avatar",
    entityId: "owner",
    variant: "full_1600",
  });

  const thumbAvatarUrl = useResolvedImageUrl({
    photo: profile.avatar,
    localOptimizedKey: profile.avatar
      ? avatarOptimizedBlobKey(profile.avatar.clientId)
      : null,
    localOriginalKey: profile.avatarPendingBlobKey,
    maxWidth: IMAGE_WIDTHS.thumb,
    cacheOnFetch: true,
    entity: "avatar",
    entityId: "owner",
    variant: "thumb_480",
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!cloudMenuOpen) {
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (
        cloudMenuRef.current &&
        !cloudMenuRef.current.contains(event.target as Node)
      ) {
        setCloudMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setCloudMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [cloudMenuOpen]);

  useEffect(() => {
    if (!viewerOpen) {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setViewerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [viewerOpen]);

  const openEditor = () => {
    setBioDraft(profile.bio);
    setEditing(true);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onUpdateInfo({ bio: bioDraft });
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) {
      return;
    }
    await onUpdateAvatar(file);
  };

  const unsyncedCount = syncSnapshot.pendingCount + syncSnapshot.failedCount;
  const syncStatusLabel = !auth.authenticated
    ? unsyncedCount > 0
      ? `${unsyncedCount} unsynced (signed out)`
      : "Signed out"
    : syncSnapshot.state === "syncing"
      ? "Syncing…"
      : syncSnapshot.state === "offline"
        ? "Offline"
        : syncSnapshot.failedCount > 0
          ? `${syncSnapshot.failedCount} retrying`
          : syncSnapshot.pendingCount > 0
            ? `${syncSnapshot.pendingCount} pending`
            : "Synced";

  const cloudTitle = auth.authenticated
    ? `${syncStatusLabel} · tap for sync & sign out`
    : `${syncStatusLabel} · tap to sign in`;

  return (
    <section
      className="flex flex-col items-center px-6 pb-8 text-center sm:pb-12"
      style={{ paddingTop: "max(2.75rem, env(safe-area-inset-top))" }}
    >
      <h1 className="sr-only">Memories</h1>

      {/* Centered circular DP: tap circle to view full uncropped image; camera badge to change */}
      <div className="relative flex items-center justify-center">
        <div
          aria-hidden="true"
          className="avatar-halo pointer-events-none absolute -inset-7 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(126, 217, 240, 0.2) 0%, rgba(30, 96, 138, 0.09) 48%, transparent 72%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 rounded-full border border-[var(--color-sea-cyan)]/20"
        />

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            if (avatarUrl || thumbAvatarUrl) {
              setViewerOpen(true);
            } else {
              fileInputRef.current?.click();
            }
          }}
          aria-label={avatarUrl || thumbAvatarUrl ? "View profile picture" : "Add profile picture"}
          className="group relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border border-[var(--color-sea-cyan)]/35 bg-[#040d18]/92 shadow-[0_20px_54px_rgba(0,0,0,0.68)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/65 sm:h-32 sm:w-32"
        >
          {thumbAvatarUrl ? (
            <img
              src={thumbAvatarUrl}
              alt="Profile picture"
              className="h-full w-full object-cover"
            />
          ) : (
            <User className="h-10 w-10 text-[var(--color-sea-cyan)]/75" strokeWidth={1.15} />
          )}
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Change profile photo"
          title="Change profile photo"
          className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-line-strong)] bg-[#05101d]/95 text-[var(--color-foam)] shadow-[0_8px_22px_rgba(0,0,0,0.65)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/70 hover:text-[var(--color-sea-cyan)]"
        >
          <Camera className="h-4 w-4" strokeWidth={1.65} />
        </motion.button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleAvatarChange}
          className="hidden"
        />
      </div>

      {/* High-contrast description directly beneath circular DP */}
      <div className="mt-5 w-full max-w-md">
        {editing ? (
          <form
            onSubmit={handleSave}
            className="space-y-3 rounded-xl border border-white/[0.12] bg-[#020812]/80 px-4 py-4 shadow-[0_18px_48px_rgba(0,0,0,0.55)] backdrop-blur-md"
          >
            <textarea
              rows={2}
              maxLength={280}
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setEditing(false);
                }
              }}
              aria-label="Profile description"
              placeholder="Write a short description…"
              autoFocus
              className="w-full resize-none border-b border-[var(--color-sea-cyan)]/55 bg-transparent px-2 py-1.5 text-center font-serif text-[1.25rem] leading-relaxed text-[#f4f9fd] placeholder:text-[var(--color-mist)]/60 focus:border-[var(--color-sea-cyan)] focus:outline-none"
            />
            <div className="flex items-center justify-center gap-6 pt-1 text-[0.875rem]">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[2.75rem] rounded-full border border-[var(--color-sea-cyan)]/45 bg-[var(--color-sea-cyan-soft)] px-5 font-medium text-[#f4f9fd] transition-colors active:opacity-75 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[2.75rem] px-3 text-[var(--color-mist)] transition-colors hover:text-[#f4f9fd]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="flex min-h-[2.25rem] items-center justify-center gap-1.5 px-2">
            <p className="font-serif text-[1.35rem] leading-relaxed tracking-[0.02em] text-[#f4f9fd] drop-shadow-[0_2px_14px_rgba(0,0,0,0.92)] sm:text-[1.5rem]">
              {profile.bio ? (
                profile.bio
              ) : (
                <span className="italic text-[#c7d9e8]/80">
                  Add a short description
                </span>
              )}
            </p>
            <button
              type="button"
              onClick={openEditor}
              aria-label="Edit description"
              title="Edit description"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--color-mist)]/75 transition-colors active:bg-white/10 hover:text-[var(--color-sea-cyan)]"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.65} />
            </button>
          </div>
        )}
      </div>

      {/* Primary Add Photo button + discreet cloud auth trigger */}
      <div className="mt-6 flex items-center justify-center gap-2.5">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenComposer}
          className="inline-flex min-h-[2.75rem] items-center justify-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/38 bg-[#041221]/72 px-6 text-[0.875rem] font-medium tracking-[0.02em] text-[#f4f9fd] shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/75 hover:bg-[#082038]/80"
        >
          <Plus className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.85} />
          Add photo
        </motion.button>

        <div ref={cloudMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              if (!auth.authenticated) {
                onOpenSignIn();
              } else {
                setCloudMenuOpen((prev) => !prev);
              }
            }}
            aria-label={cloudTitle}
            aria-expanded={auth.authenticated ? cloudMenuOpen : undefined}
            title={cloudTitle}
            className="relative flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.12] bg-[#041221]/68 text-[var(--color-mist)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/50 hover:text-[var(--color-foam)]"
          >
            {syncSnapshot.state === "syncing" ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--color-sea-cyan)]" strokeWidth={1.7} />
            ) : auth.authenticated ? (
              <Cloud
                className={`h-4 w-4 ${
                  syncSnapshot.failedCount > 0
                    ? "text-rose-300"
                    : "text-[var(--color-sea-cyan)]"
                }`}
                strokeWidth={1.65}
              />
            ) : (
              <CloudOff className="h-4 w-4 text-[var(--color-mist)]/80" strokeWidth={1.65} />
            )}
            {unsyncedCount > 0 && (
              <span
                aria-hidden="true"
                className={`absolute right-2 top-2 h-1.5 w-1.5 rounded-full ${
                  syncSnapshot.failedCount > 0
                    ? "bg-rose-400"
                    : "bg-[var(--color-sea-cyan)]"
                }`}
              />
            )}
          </button>

          <AnimatePresence>
            {auth.authenticated && cloudMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                role="menu"
                className="absolute right-0 top-13 z-40 w-56 rounded-xl border border-white/[0.14] bg-[#04101d]/95 p-2 text-left shadow-[0_18px_48px_rgba(0,0,0,0.68)] backdrop-blur-xl"
              >
                <div className="border-b border-white/[0.08] px-3 py-2">
                  <p className="text-[0.75rem] font-medium text-[var(--color-foam)]">
                    {syncStatusLabel}
                  </p>
                  {unsyncedCount > 0 && (
                    <p className="mt-0.5 text-[0.7rem] leading-snug text-[var(--color-mist)]/80">
                      Unsynced items stay saved locally if you sign out.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCloudMenuOpen(false);
                    void onSyncNow();
                  }}
                  className="mt-1 flex min-h-[2.5rem] w-full items-center gap-2.5 rounded-lg px-3 text-[0.8125rem] text-[var(--color-foam)] transition-colors hover:bg-white/[0.07]"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--color-sea-cyan)]" strokeWidth={1.7} />
                  Sync now
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCloudMenuOpen(false);
                    onSignOut();
                  }}
                  className="flex min-h-[2.5rem] w-full items-center gap-2.5 rounded-lg px-3 text-[0.8125rem] text-[var(--color-mist)] transition-colors hover:bg-white/[0.07] hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.7} />
                  Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Portal full-screen DP viewer: uncropped original image, never trapped by transformed ancestors */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {viewerOpen && (avatarUrl || thumbAvatarUrl) && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22 }}
                role="dialog"
                aria-modal="true"
                aria-label="Profile picture"
                onClick={() => setViewerOpen(false)}
                className="fixed inset-0 z-[80] flex items-center justify-center bg-[#01050b]/96 p-4 backdrop-blur-xl"
                style={{
                  paddingTop: "max(3.5rem, env(safe-area-inset-top))",
                  paddingBottom: "max(2rem, env(safe-area-inset-bottom))",
                }}
              >
                <button
                  type="button"
                  onClick={() => setViewerOpen(false)}
                  aria-label="Close profile picture viewer"
                  className="fixed right-4 flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.16] bg-[#040e1a]/85 text-[#f4f9fd] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/60 hover:text-[var(--color-sea-cyan)]"
                  style={{ top: "max(1rem, env(safe-area-inset-top))" }}
                >
                  <X className="h-5 w-5" strokeWidth={1.7} />
                </button>

                <motion.img
                  src={avatarUrl || thumbAvatarUrl || ""}
                  alt="Profile picture full size"
                  onClick={(e) => e.stopPropagation()}
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                  className="max-h-full max-w-full object-contain shadow-[0_28px_90px_rgba(0,0,0,0.8)]"
                />
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </section>
  );
}
