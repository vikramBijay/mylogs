"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { motion } from "framer-motion";
import { Camera, Plus, User } from "lucide-react";
import { useResolvedImageUrl } from "@/hooks/useResolvedImageUrl";
import { avatarOptimizedBlobKey } from "@/lib/sync/engine";
import type { LocalProfile } from "@/types/mylog";

interface ProfileHeaderProps {
  profile: LocalProfile;
  onUpdateInfo: (patch: { name?: string; bio?: string }) => Promise<void>;
  onUpdateAvatar: (file: File) => Promise<void>;
  onOpenComposer: () => void;
}

export function ProfileHeader({
  profile,
  onUpdateInfo,
  onUpdateAvatar,
  onOpenComposer,
}: ProfileHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState(false);
  const [bioDraft, setBioDraft] = useState(profile.bio);
  const [saving, setSaving] = useState(false);

  const avatarUrl = useResolvedImageUrl({
    photo: profile.avatar,
    localOptimizedKey: profile.avatar
      ? avatarOptimizedBlobKey(profile.avatar.clientId)
      : null,
    localOriginalKey: profile.avatarPendingBlobKey,
    maxWidth: 480,
  });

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

  return (
    <section className="flex flex-col items-center px-6 pb-10 pt-8 text-center sm:pb-14 sm:pt-14">
      <h1 className="sr-only">Memories</h1>
      {/* Centered circular DP with diffused ambient cyan light halo */}
      <div className="relative flex items-center justify-center">
        <div
          aria-hidden="true"
          className="avatar-halo pointer-events-none absolute -inset-7 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(126, 217, 240, 0.26) 0%, rgba(42, 128, 178, 0.12) 48%, transparent 72%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 rounded-full border border-[var(--color-sea-cyan)]/20"
        />

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={() => fileInputRef.current?.click()}
          aria-label="Change profile picture"
          className="group relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border border-[var(--color-sea-cyan)]/35 bg-[#051120]/90 shadow-[0_20px_54px_rgba(0,0,0,0.58)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/65 sm:h-36 sm:w-36"
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={profile.name || "Profile picture"}
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <User className="h-10 w-10 text-[var(--color-sea-cyan)]/75" strokeWidth={1.15} />
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-[#030912]/48 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <Camera className="h-5 w-5 text-[var(--color-foam)]" strokeWidth={1.5} />
          </span>
        </motion.button>

        {/* Always-visible discreet mobile camera touch badge (no hover-only interaction) */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Upload profile photo"
          className="absolute bottom-0.5 right-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-[var(--color-line-strong)] bg-[#061322]/90 text-[var(--color-foam)] shadow-[0_6px_18px_rgba(0,0,0,0.55)] backdrop-blur-md transition-colors active:scale-95 hover:border-[var(--color-sea-cyan)]/65 hover:text-[var(--color-sea-cyan)] sm:h-9 sm:w-9"
        >
          <Camera className="h-3.5 w-3.5" strokeWidth={1.65} />
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleAvatarChange}
          className="hidden"
        />
      </div>

      {/* Description directly beneath circular DP (no name) */}
      <div className="mt-6 w-full max-w-md">
        {editing ? (
          <form onSubmit={handleSave} className="space-y-3">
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
              className="w-full resize-none border-b border-[var(--color-sea-cyan)]/55 bg-transparent px-2 py-1.5 text-center font-serif text-[1.3rem] leading-relaxed text-[var(--color-foam)] placeholder:text-[var(--color-slate-dim)] focus:border-[var(--color-sea-cyan)] focus:outline-none"
            />
            <div className="flex items-center justify-center gap-6 pt-1 text-[0.875rem]">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[2.75rem] px-3 font-medium text-[var(--color-sea-cyan)] transition-opacity active:opacity-70 disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-[2.75rem] px-3 text-[var(--color-mist)] transition-colors hover:text-[var(--color-foam)]"
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={openEditor}
            aria-label="Edit description"
            className="mx-auto block min-h-[2.5rem] w-full rounded-md px-2 py-1 font-serif text-[1.45rem] leading-relaxed tracking-[0.02em] text-[var(--color-foam)] drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] transition-opacity active:opacity-70 hover:opacity-85 sm:text-[1.6rem]"
          >
            {profile.bio ? (
              profile.bio
            ) : (
              <span className="italic text-[var(--color-mist)]/65">
                Tap to add a short description
              </span>
            )}
          </button>
        )}
      </div>

      {/* Primary glassmorphic Add Photo control */}
      <motion.button
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={onOpenComposer}
        className="mt-7 inline-flex min-h-[2.875rem] items-center justify-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/35 bg-[#092036]/55 px-7 text-[0.875rem] font-medium tracking-[0.02em] text-[var(--color-foam)] shadow-[0_12px_36px_rgba(0,0,0,0.42)] backdrop-blur-md transition-colors hover:border-[var(--color-sea-cyan)]/70 hover:bg-[#0d2d4a]/65"
      >
        <Plus className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.85} />
        Add photo
      </motion.button>
    </section>
  );
}
