"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Camera, Plus } from "lucide-react";
import { CloudSignInModal } from "@/components/auth/CloudSignInModal";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { PostComposer } from "@/components/gallery/PostComposer";
import { PostDetailModal } from "@/components/gallery/PostDetailModal";
import { useNavDrawerContext } from "@/components/layout/NavDrawerContext";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { useCloudAuth } from "@/hooks/useCloudAuth";
import { useMylogData } from "@/hooks/useMylogData";

export default function ProfileMemoriesPage() {
  const auth = useCloudAuth();
  const { setCloudControls } = useNavDrawerContext();
  const [signInOpen, setSignInOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const data = useMylogData({
    authenticated: auth.authenticated,
    onUnauthorized: () => {
      void auth.refresh();
    },
  });

  useEffect(() => {
    const syncSnapshot = data.syncSnapshot;
    const statusText = auth.loading
      ? "Checking cloud"
      : !auth.apiReachable || !auth.configured
        ? "Local only"
        : !auth.authenticated
          ? syncSnapshot.pendingCount > 0
            ? `${syncSnapshot.pendingCount} queued (signed out)`
            : "Sync paused"
          : syncSnapshot.state === "offline"
            ? "Offline"
            : syncSnapshot.state === "syncing"
              ? "Syncing…"
              : syncSnapshot.failedCount > 0
                ? `${syncSnapshot.failedCount} retrying`
                : syncSnapshot.pendingCount > 0
                  ? `${syncSnapshot.pendingCount} pending`
                  : "Synced";

    const dotClass =
      syncSnapshot.failedCount > 0
        ? "bg-rose-400"
        : auth.authenticated && syncSnapshot.state !== "offline"
          ? "bg-[var(--color-sea-cyan)]"
          : "bg-[var(--color-slate-dim)]";

    setCloudControls({
      statusText,
      dotClass,
      showAlertDot: syncSnapshot.failedCount > 0,
      authenticated: auth.authenticated,
      onOpenSignIn: () => setSignInOpen(true),
      onSignOut: () => void auth.signOut(),
    });

    return () => {
      setCloudControls(null);
    };
  }, [
    auth.loading,
    auth.apiReachable,
    auth.configured,
    auth.authenticated,
    auth.signOut,
    data.syncSnapshot,
    setCloudControls,
  ]);

  const selectedPost = useMemo(
    () =>
      selectedPostId
        ? data.posts.find((post) => post.clientId === selectedPostId) ?? null
        : null,
    [data.posts, selectedPostId]
  );

  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-3 sm:px-6"
      style={{ paddingBottom: "max(2.5rem, env(safe-area-inset-bottom))" }}
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      >
        <ProfileHeader
          profile={data.profile}
          onUpdateInfo={data.updateProfileInfo}
          onUpdateAvatar={data.updateProfileAvatar}
          onOpenComposer={() => setComposerOpen(true)}
        />
      </motion.div>

      <section aria-label="Photo memories" className="flex flex-1 flex-col">
        {!data.ready ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
            {[0, 1, 2].map((slot) => (
              <div
                key={slot}
                className="aspect-[4/5] rounded-[8px] bg-[#071628]/45 ring-1 ring-white/[0.06]"
              />
            ))}
          </div>
        ) : data.posts.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.08 }}
            className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center rounded-2xl border border-white/[0.09] bg-[#041120]/42 px-8 py-14 text-center shadow-[0_24px_70px_rgba(0,0,0,0.38)] backdrop-blur-md"
          >
            <div className="relative flex h-20 w-20 items-center justify-center">
              <span
                aria-hidden="true"
                className="empty-ripple absolute inset-0 rounded-full border border-[var(--color-sea-cyan)]/35"
              />
              <span
                aria-hidden="true"
                className="empty-ripple-delayed absolute inset-0 rounded-full border border-[var(--color-sea-cyan)]/25"
              />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full border border-[var(--color-sea-cyan)]/30 bg-[#082038]/75">
                <Camera
                  className="h-6 w-6 text-[var(--color-sea-cyan)]/85"
                  strokeWidth={1.35}
                />
              </span>
            </div>

            <h2 className="mt-6 font-serif text-[1.6rem] font-normal leading-snug text-[var(--color-foam)]">
              Quiet waters wait for your first frame.
            </h2>
            <p className="mt-2 max-w-[26ch] text-[0.875rem] leading-relaxed text-[var(--color-mist)]/85">
              Save a single photo to keep it locally first, with full original quality preserved.
            </p>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => setComposerOpen(true)}
              className="mt-7 inline-flex min-h-[2.875rem] items-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/45 bg-[var(--color-sea-cyan-soft)] px-6 text-[0.875rem] font-medium text-[var(--color-foam)] transition-colors hover:border-[var(--color-sea-cyan)]/80"
            >
              <Plus className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.85} />
              Add your first photo
            </motion.button>
          </motion.div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5">
            {data.posts.map((post, index) => (
              <PhotoTile
                key={post.clientId}
                post={post}
                index={index}
                onSelect={(item) => setSelectedPostId(item.clientId)}
              />
            ))}
          </div>
        )}
      </section>

      <PostComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreate={data.createPost}
      />

      <PostDetailModal
        post={selectedPost}
        onClose={() => setSelectedPostId(null)}
        onEditCaption={data.editPostCaption}
        onDelete={data.deletePost}
      />

      <CloudSignInModal
        open={signInOpen}
        onClose={() => setSignInOpen(false)}
        onSubmit={auth.signIn}
        error={auth.error}
        onClearError={auth.clearError}
      />
    </div>
  );
}
