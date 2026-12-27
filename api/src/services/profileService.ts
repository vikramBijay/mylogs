import { connectToDatabase } from "../config/db.js";
import { ProfileModel } from "../models/Profile.js";
import { SyncReceiptModel } from "../models/SyncReceipt.js";
import type { PhotoAssetInput, UpdateProfileInput } from "../validators/mediaValidator.js";
import type { AssetDestroyService } from "./cloudinaryService.js";

export interface ProfileRecord {
  name: string;
  bio: string;
  avatar: PhotoAssetInput | null;
  version: number;
  updatedAt: string;
}

export interface ProfileRepository {
  get(): Promise<ProfileRecord>;
  update(patch: {
    name?: string;
    bio?: string;
    avatar?: PhotoAssetInput | null;
  }): Promise<ProfileRecord>;
  hasReceipt(opId: string): Promise<boolean>;
  saveReceipt(opId: string): Promise<void>;
}

const DEFAULT_PROFILE_NAME = "My Archive";
const RECEIPT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function toProfileRecord(doc: {
  name: string;
  bio?: string | null;
  avatar?: PhotoAssetInput | null;
  version: number;
  updatedAt?: Date | null;
}): ProfileRecord {
  return {
    name: doc.name,
    bio: doc.bio ?? "",
    avatar: doc.avatar ?? null,
    version: doc.version,
    updatedAt: (doc.updatedAt ?? new Date()).toISOString(),
  };
}

export function createMongoProfileRepository(mongoUri: string): ProfileRepository {
  return {
    async get() {
      await connectToDatabase(mongoUri);
      const doc = await ProfileModel.findOne({ singletonKey: "owner" }).lean();
      if (!doc) {
        return {
          name: DEFAULT_PROFILE_NAME,
          bio: "",
          avatar: null,
          version: 1,
          updatedAt: new Date(0).toISOString(),
        };
      }
      return toProfileRecord({
        name: doc.name,
        bio: doc.bio,
        avatar: (doc.avatar as PhotoAssetInput | null | undefined) ?? null,
        version: doc.version,
        updatedAt: doc.updatedAt,
      });
    },
    async update(patch) {
      await connectToDatabase(mongoUri);
      const setFields: Record<string, unknown> = {};
      if (patch.name !== undefined) setFields.name = patch.name;
      if (patch.bio !== undefined) setFields.bio = patch.bio;
      if (patch.avatar !== undefined) setFields.avatar = patch.avatar;

      const doc = await ProfileModel.findOneAndUpdate(
        { singletonKey: "owner" },
        {
          $set: setFields,
          $inc: { version: 1 },
          $setOnInsert: {
            singletonKey: "owner",
            ...(patch.name === undefined ? { name: DEFAULT_PROFILE_NAME } : {}),
            ...(patch.bio === undefined ? { bio: "" } : {}),
            ...(patch.avatar === undefined ? { avatar: null } : {}),
          },
        },
        { upsert: true, new: true }
      ).lean();

      return toProfileRecord({
        name: doc.name,
        bio: doc.bio,
        avatar: (doc.avatar as PhotoAssetInput | null | undefined) ?? null,
        version: doc.version,
        updatedAt: doc.updatedAt,
      });
    },
    async hasReceipt(opId) {
      await connectToDatabase(mongoUri);
      const found = await SyncReceiptModel.exists({ opId });
      return Boolean(found);
    },
    async saveReceipt(opId) {
      await connectToDatabase(mongoUri);
      await SyncReceiptModel.updateOne(
        { opId },
        {
          $setOnInsert: {
            opId,
            entityType: "profile",
            entityId: "owner",
            action: "update",
            expiresAt: new Date(Date.now() + RECEIPT_TTL_MS),
          },
        },
        { upsert: true }
      );
    },
  };
}

export class ProfileService {
  private readonly repo: ProfileRepository;
  private readonly assets: AssetDestroyService;

  constructor(repo: ProfileRepository, assets: AssetDestroyService) {
    this.repo = repo;
    this.assets = assets;
  }

  public async getProfile(): Promise<ProfileRecord> {
    return this.repo.get();
  }

  public async updateProfile(input: UpdateProfileInput): Promise<ProfileRecord> {
    if (input.opId && (await this.repo.hasReceipt(input.opId))) {
      return this.repo.get();
    }

    const previous = await this.repo.get();
    const updated = await this.repo.update({
      name: input.name,
      bio: input.bio,
      avatar: input.avatar,
    });

    // Clean up replaced or cleared avatar asset safely.
    if (
      input.avatar !== undefined &&
      previous.avatar &&
      previous.avatar.cloudinaryPublicId !== input.avatar?.cloudinaryPublicId
    ) {
      await this.assets.destroyAsset(previous.avatar.cloudinaryPublicId).catch(() => undefined);
    }

    if (input.opId) {
      await this.repo.saveReceipt(input.opId);
    }

    return updated;
  }
}
