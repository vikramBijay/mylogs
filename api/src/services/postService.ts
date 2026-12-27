import { connectToDatabase } from "../config/db.js";
import { PostModel } from "../models/Post.js";
import { SyncReceiptModel } from "../models/SyncReceipt.js";
import { ApiError } from "../utils/apiError.js";
import type { PhotoAssetInput, UpsertPostInput } from "../validators/mediaValidator.js";
import type { AssetDestroyService } from "./cloudinaryService.js";

export interface PostRecord {
  clientId: string;
  caption: string;
  originalUploadDate: string;
  photos: PhotoAssetInput[];
  deletedAt: string | null;
  version: number;
  updatedAt: string;
}

export interface PostRepository {
  listActive(): Promise<PostRecord[]>;
  listUpdatedSince(since: Date | null): Promise<PostRecord[]>;
  findByClientId(clientId: string): Promise<PostRecord | null>;
  upsert(input: {
    clientId: string;
    caption: string;
    originalUploadDate: Date;
    photos: PhotoAssetInput[];
  }): Promise<PostRecord>;
  updateCaption(clientId: string, caption: string): Promise<PostRecord | null>;
  markDeleted(clientId: string, deletedAt: Date): Promise<PostRecord | null>;
  hasReceipt(opId: string): Promise<boolean>;
  saveReceipt(
    opId: string,
    entityId: string,
    action: "upsert" | "update" | "delete"
  ): Promise<void>;
}

const RECEIPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function toPostRecord(doc: {
  clientId: string;
  caption?: string | null;
  originalUploadDate: Date;
  photos: unknown[];
  deletedAt?: Date | null;
  version: number;
  updatedAt?: Date | null;
}): PostRecord {
  return {
    clientId: doc.clientId,
    caption: doc.caption ?? "",
    originalUploadDate: doc.originalUploadDate.toISOString(),
    photos: doc.photos as PhotoAssetInput[],
    deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    version: doc.version,
    updatedAt: (doc.updatedAt ?? doc.originalUploadDate).toISOString(),
  };
}

export function createMongoPostRepository(mongoUri: string): PostRepository {
  return {
    async listActive() {
      await connectToDatabase(mongoUri);
      const docs = await PostModel.find({ deletedAt: null })
        .sort({ originalUploadDate: -1 })
        .lean();
      return docs.map((doc) => toPostRecord(doc));
    },
    async listUpdatedSince(since) {
      await connectToDatabase(mongoUri);
      const filter = since ? { updatedAt: { $gte: since } } : {};
      const docs = await PostModel.find(filter)
        .sort({ originalUploadDate: -1 })
        .lean();
      return docs.map((doc) => toPostRecord(doc));
    },
    async findByClientId(clientId) {
      await connectToDatabase(mongoUri);
      const doc = await PostModel.findOne({ clientId }).lean();
      return doc ? toPostRecord(doc) : null;
    },
    async upsert(input) {
      await connectToDatabase(mongoUri);
      const existing = await PostModel.findOne({ clientId: input.clientId }).lean();
      if (existing?.deletedAt) {
        return toPostRecord(existing);
      }

      const doc = await PostModel.findOneAndUpdate(
        { clientId: input.clientId },
        {
          $set: {
            caption: input.caption,
            photos: input.photos,
          },
          $setOnInsert: {
            clientId: input.clientId,
            originalUploadDate: input.originalUploadDate,
            deletedAt: null,
          },
          $inc: { version: 1 },
        },
        { upsert: true, new: true }
      ).lean();

      return toPostRecord(doc);
    },
    async updateCaption(clientId, caption) {
      await connectToDatabase(mongoUri);
      const doc = await PostModel.findOneAndUpdate(
        { clientId, deletedAt: null },
        { $set: { caption }, $inc: { version: 1 } },
        { new: true }
      ).lean();
      return doc ? toPostRecord(doc) : null;
    },
    async markDeleted(clientId, deletedAt) {
      await connectToDatabase(mongoUri);
      const existing = await PostModel.findOne({ clientId }).lean();
      if (!existing) {
        return null;
      }
      if (existing.deletedAt) {
        return toPostRecord(existing);
      }
      const doc = await PostModel.findOneAndUpdate(
        { clientId },
        { $set: { deletedAt }, $inc: { version: 1 } },
        { new: true }
      ).lean();
      return doc ? toPostRecord(doc) : null;
    },
    async hasReceipt(opId) {
      await connectToDatabase(mongoUri);
      const found = await SyncReceiptModel.exists({ opId });
      return Boolean(found);
    },
    async saveReceipt(opId, entityId, action) {
      await connectToDatabase(mongoUri);
      await SyncReceiptModel.updateOne(
        { opId },
        {
          $setOnInsert: {
            opId,
            entityType: "post",
            entityId,
            action,
            expiresAt: new Date(Date.now() + RECEIPT_TTL_MS),
          },
        },
        { upsert: true }
      );
    },
  };
}

export class PostService {
  private readonly repo: PostRepository;
  private readonly assets: AssetDestroyService;

  constructor(repo: PostRepository, assets: AssetDestroyService) {
    this.repo = repo;
    this.assets = assets;
  }

  public async listPosts(): Promise<PostRecord[]> {
    return this.repo.listActive();
  }

  public async listUpdatedSince(since: Date | null): Promise<PostRecord[]> {
    return this.repo.listUpdatedSince(since);
  }

  public async upsertPost(input: UpsertPostInput): Promise<PostRecord> {
    if (input.opId && (await this.repo.hasReceipt(input.opId))) {
      const existing = await this.repo.findByClientId(input.clientId);
      if (existing) {
        return existing;
      }
    }

    const existing = await this.repo.findByClientId(input.clientId);
    // If a tombstone already exists, respect deletion and clean up any late-arriving assets.
    if (existing?.deletedAt) {
      await Promise.all(
        input.photos.map((photo) =>
          this.assets.destroyAsset(photo.cloudinaryPublicId).catch(() => undefined)
        )
      );
      if (input.opId) {
        await this.repo.saveReceipt(input.opId, input.clientId, "upsert");
      }
      return existing;
    }

    const record = await this.repo.upsert({
      clientId: input.clientId,
      caption: input.caption,
      originalUploadDate: new Date(input.originalUploadDate),
      photos: input.photos,
    });

    if (input.opId) {
      await this.repo.saveReceipt(input.opId, input.clientId, "upsert");
    }

    return record;
  }

  public async updateCaption(
    clientId: string,
    caption: string,
    opId?: string
  ): Promise<PostRecord> {
    if (opId && (await this.repo.hasReceipt(opId))) {
      const existing = await this.repo.findByClientId(clientId);
      if (existing) {
        return existing;
      }
    }

    const updated = await this.repo.updateCaption(clientId, caption);
    if (!updated) {
      throw new ApiError(404, "POST_NOT_FOUND", "Post not found or already deleted.");
    }

    if (opId) {
      await this.repo.saveReceipt(opId, clientId, "update");
    }

    return updated;
  }

  public async deletePost(clientId: string, opId?: string): Promise<{ deleted: true; clientId: string }> {
    const existing = await this.repo.findByClientId(clientId);
    if (!existing) {
      if (opId) {
        await this.repo.saveReceipt(opId, clientId, "delete");
      }
      return { deleted: true, clientId };
    }

    // Safely remove Cloudinary assets idempotently ("not found" is ignored).
    await Promise.all(
      existing.photos.map((photo) =>
        this.assets.destroyAsset(photo.cloudinaryPublicId).catch(() => undefined)
      )
    );

    await this.repo.markDeleted(clientId, new Date());

    if (opId) {
      await this.repo.saveReceipt(opId, clientId, "delete");
    }

    return { deleted: true, clientId };
  }
}
