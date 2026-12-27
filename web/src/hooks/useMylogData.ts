"use client";

import { useCallback, useEffect, useState } from "react";
import { readImageDimensions } from "@/lib/images/cloudinary";
import { createClientId, indexedDbStorage } from "@/lib/storage/indexeddb";
import {
  avatarOriginalBlobKey,
  originalBlobKey,
  syncEngine,
} from "@/lib/sync/engine";
import type {
  CloudSyncSnapshot,
  LocalPost,
  LocalProfile,
  PhotoAsset,
} from "@/types/mylog";

const DEFAULT_PROFILE: LocalProfile = {
  id: "owner",
  name: "My Archive",
  bio: "",
  avatar: null,
  avatarPendingBlobKey: null,
  avatarClearedPending: false,
  syncStatus: "local",
  lastError: null,
  updatedAt: new Date(0).toISOString(),
  version: 0,
};

export function useMylogData(options: {
  authenticated: boolean;
  onUnauthorized: () => void;
}) {
  const { authenticated, onUnauthorized } = options;

  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<LocalProfile>(DEFAULT_PROFILE);
  const [posts, setPosts] = useState<LocalPost[]>([]);
  const [syncSnapshot, setSyncSnapshot] = useState<CloudSyncSnapshot>(
    syncEngine.getSnapshot()
  );

  const loadLocal = useCallback(async () => {
    try {
      const [localProfile, localPosts] = await Promise.all([
        indexedDbStorage.getProfile(),
        indexedDbStorage.listPosts(),
      ]);
      setProfile(localProfile ?? DEFAULT_PROFILE);
      setPosts(localPosts);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void loadLocal();
    const unsubscribe = syncEngine.subscribe(() => {
      setSyncSnapshot(syncEngine.getSnapshot());
      void loadLocal();
    });
    return unsubscribe;
  }, [loadLocal]);

  useEffect(() => {
    syncEngine.setUnauthorizedHandler(onUnauthorized);
    return () => syncEngine.setUnauthorizedHandler(null);
  }, [onUnauthorized]);

  useEffect(() => {
    syncEngine.setAuthenticated(authenticated);
  }, [authenticated]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const handleOnline = () => {
      void syncEngine.flush({ pullDelta: true });
    };

    const handleOffline = () => {
      void syncEngine.refreshQueueCounts();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncEngine.flush({ pullDelta: true });
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const requestPersistentStorage = useCallback(() => {
    if (typeof navigator !== "undefined" && navigator.storage?.persist) {
      void navigator.storage.persist().catch(() => undefined);
    }
  }, []);

  const updateProfileInfo = useCallback(
    async (patch: { name?: string; bio?: string }) => {
      const existing = (await indexedDbStorage.getProfile()) ?? DEFAULT_PROFILE;
      const next: LocalProfile = {
        ...existing,
        ...(patch.name !== undefined ? { name: patch.name.trim() || "My Archive" } : {}),
        ...(patch.bio !== undefined ? { bio: patch.bio.trim() } : {}),
        syncStatus: authenticated ? "pending" : "local",
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      await indexedDbStorage.saveProfile(next);
      setProfile(next);
      await syncEngine.enqueueProfileUpdate(next);
    },
    [authenticated]
  );

  const updateProfileAvatar = useCallback(
    async (file: File) => {
      requestPersistentStorage();
      const existing = (await indexedDbStorage.getProfile()) ?? DEFAULT_PROFILE;
      const dimensions = await readImageDimensions(file);
      const photoClientId = createClientId("avatar");
      const blobKey = avatarOriginalBlobKey(photoClientId);

      // Remove previous unsynced avatar blob if any
      if (existing.avatarPendingBlobKey) {
        await indexedDbStorage.deleteMediaBlob(existing.avatarPendingBlobKey);
      }

      await indexedDbStorage.putMediaBlob({
        key: blobKey,
        kind: "avatar_original",
        blob: file,
        mimeType: file.type || "image/jpeg",
        originalFilename: file.name || "avatar.jpg",
        updatedAt: new Date().toISOString(),
      });

      const localAvatar: PhotoAsset = {
        clientId: photoClientId,
        cloudinaryPublicId: "",
        originalUrl: "",
        format: (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg",
        mimeType: file.type || "image/jpeg",
        bytes: file.size,
        width: dimensions.width,
        height: dimensions.height,
        originalFilename: file.name || "avatar.jpg",
      };

      const next: LocalProfile = {
        ...existing,
        avatar: localAvatar,
        avatarPendingBlobKey: blobKey,
        avatarClearedPending: false,
        syncStatus: authenticated ? "pending" : "local",
        lastError: null,
        updatedAt: new Date().toISOString(),
      };

      await indexedDbStorage.saveProfile(next);
      setProfile(next);
      await syncEngine.enqueueProfileUpdate(next);
    },
    [authenticated, requestPersistentStorage]
  );

  const createPost = useCallback(
    async (files: File[], caption: string) => {
      if (files.length === 0) {
        return null;
      }
      requestPersistentStorage();

      const postClientId = createClientId("post");
      const now = new Date().toISOString();
      const photos: PhotoAsset[] = [];

      for (const file of files) {
        const photoClientId = createClientId("photo");
        const dimensions = await readImageDimensions(file);
        const origKey = originalBlobKey(postClientId, photoClientId);

        await indexedDbStorage.putMediaBlob({
          key: origKey,
          kind: "original",
          blob: file,
          mimeType: file.type || "image/jpeg",
          originalFilename: file.name || "memory.jpg",
          updatedAt: now,
        });

        const ext = (file.name.split(".").pop() || "")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");

        photos.push({
          clientId: photoClientId,
          cloudinaryPublicId: "",
          originalUrl: "",
          format: ext || file.type.split("/")[1]?.replace(/[^a-z0-9]/g, "") || "jpg",
          mimeType: file.type || "image/jpeg",
          bytes: file.size,
          width: dimensions.width,
          height: dimensions.height,
          originalFilename: file.name || "memory.jpg",
        });
      }

      const newPost: LocalPost = {
        clientId: postClientId,
        caption: caption.trim(),
        originalUploadDate: now,
        photos,
        deletedAt: null,
        syncStatus: authenticated ? "pending" : "local",
        lastError: null,
        updatedAt: now,
        version: 1,
      };

      await indexedDbStorage.savePost(newPost);
      setPosts((prev) =>
        [newPost, ...prev].sort((a, b) =>
          b.originalUploadDate.localeCompare(a.originalUploadDate)
        )
      );
      await syncEngine.enqueuePostCreate(newPost);
      return newPost;
    },
    [authenticated, requestPersistentStorage]
  );

  const editPostCaption = useCallback(
    async (clientId: string, caption: string) => {
      const existing = await indexedDbStorage.getPost(clientId);
      if (!existing || existing.deletedAt) {
        return;
      }
      const next: LocalPost = {
        ...existing,
        caption: caption.trim(),
        syncStatus: authenticated ? "pending" : existing.syncStatus === "synced" ? "pending" : "local",
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
      await indexedDbStorage.savePost(next);
      setPosts((prev) =>
        prev.map((item) => (item.clientId === clientId ? next : item))
      );
      await syncEngine.enqueuePostCaptionEdit(clientId, next.caption);
    },
    [authenticated]
  );

  const deletePost = useCallback(async (post: LocalPost) => {
    setPosts((prev) => prev.filter((item) => item.clientId !== post.clientId));
    await syncEngine.enqueuePostDelete(post);
  }, []);

  const syncNow = useCallback(async () => {
    await syncEngine.retryAllNow();
    await loadLocal();
  }, [loadLocal]);

  const clearSyncedCacheOnLogout = useCallback(async () => {
    await syncEngine.clearSyncedCacheOnly();
    await loadLocal();
  }, [loadLocal]);

  return {
    ready,
    profile,
    posts,
    syncSnapshot,
    updateProfileInfo,
    updateProfileAvatar,
    createPost,
    editPostCaption,
    deletePost,
    syncNow,
    clearSyncedCacheOnLogout,
  };
}
