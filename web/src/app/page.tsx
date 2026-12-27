"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Camera, Plus } from "lucide-react";
import { CloudSignInModal } from "@/components/auth/CloudSignInModal";
import { OwnerLoginScreen } from "@/components/auth/OwnerLoginScreen";
import { PhotoTile } from "@/components/gallery/PhotoTile";
import { PostComposer } from "@/components/gallery/PostComposer";
import { PostDetailModal } from "@/components/gallery/PostDetailModal";
import { TopNav } from "@/components/layout/TopNav";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { useCloudAuth } from "@/hooks/useCloudAuth";
import { useMylogData } from "@/hooks/useMylogData";

export default function ProfileMemoriesPage() {
  const auth = useCloudAuth();
  const [signInOpen, setSignInOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const data = useMylogData({
    authenticated: auth.authenticated,
    onUnauthorized: () => {
      void auth.refresh();
    },
  });

  const selectedPost = useMemo(
    () =>
      selectedPostId
        ? data.posts.find((post) => post.clientId === selectedPostId) ?? null
        : null,
    [data.posts, selectedPostId]
  );

  const handleSignOut = async () => {
    await auth.signOut();
    await data.clearSyncedCacheOnLogout();
  };

  // Strict owner gate: signed-out visitors only see the login screen.
  // An already-authenticated owner keeps offline access if the API is unreachable.
  const isAllowed =
    auth.authenticated || (!auth.apiReachable && auth.hasOfflineUnlock);

  if (auth.loading) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <div
          aria-label="Loading"
          className="h-6 w-6 animate-spin rounded-full border border-[var(--color-sea-cyan)]/30 border-t-[var(--color-sea-cyan)]"
        />
      </div>
    );
  }

  if (!isAllowed) {
    return (
      <OwnerLoginScreen
        onSubmit={auth.signIn}
        error={auth.error}
        onClearError={auth.clearError}
      />
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-5xl flex-1 flex-col"
      style={{ paddingBottom: "calc(6rem + env(safe-area-inset-bottom))" }}
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.4 }}
      >
        <ProfileHeader
          profile={data.profile}
          auth={auth}
          syncSnapshot={data.syncSnapshot}
          onUpdateInfo={data.updateProfileInfo}
          onUpdateAvatar={data.updateProfileAvatar}
          onOpenComposer={() => setComposerOpen(true)}
          onOpenSignIn={() => setSignInOpen(true)}
          onSignOut={() => void handleSignOut()}
          onSyncNow={data.syncNow}
        />
      </motion.div>

      {/* Instagram-style 4-column evenly sized square photo grid */}
      <section aria-label="Photo memories" className="flex flex-1 flex-col">
        {!data.ready ? (
          <div className="grid grid-cols-4 gap-0.5 sm:gap-1">
            {[0, 1, 2, 3].map((slot) => (
              <div key={slot} className="aspect-square bg-[#071628]/45" />
            ))}
          </div>
        ) : data.posts.length === 0 ? (
          <div className="mx-auto mt-2 flex w-[calc(100%-2rem)] max-w-sm flex-col items-center justify-center rounded-2xl border border-white/[0.09] bg-[#041120]/46 px-6 py-8 text-center backdrop-blur-md">
            <div className="relative flex h-16 w-16 items-center justify-center">
              <span
                aria-hidden="true"
                className="empty-ripple absolute inset-0 rounded-full border border-[var(--color-sea-cyan)]/30"
              />
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full border border-[var(--color-sea-cyan)]/30 bg-[#082038]/75">
                <Camera
                  className="h-5 w-5 text-[var(--color-sea-cyan)]/85"
                  strokeWidth={1.35}
                />
              </span>
            </div>

            <h2 className="mt-5 font-serif text-[1.45rem] font-normal leading-snug text-[var(--color-foam)]">
              Quiet waters wait for your first frame.
            </h2>
            <p className="mt-2 max-w-[26ch] text-[0.8125rem] leading-relaxed text-[var(--color-mist)]/85">
              Save a photo locally first, with full original quality preserved.
            </p>

            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="mt-6 inline-flex min-h-[2.75rem] items-center gap-2 rounded-full border border-[var(--color-sea-cyan)]/45 bg-[var(--color-sea-cyan-soft)] px-6 text-[0.875rem] font-medium text-[var(--color-foam)] transition-colors hover:border-[var(--color-sea-cyan)]/80"
            >
              <Plus className="h-4 w-4 text-[var(--color-sea-cyan)]" strokeWidth={1.85} />
              Add photo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-0.5 sm:gap-1">
            {data.posts.map((post) => (
              <PhotoTile
                key={post.clientId}
                post={post}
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

      <TopNav />
    </div>
  );
}
