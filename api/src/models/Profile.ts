import mongoose, { type InferSchemaType, type Model } from "mongoose";

const photoAssetSubSchema = new mongoose.Schema(
  {
    clientId: { type: String, required: true, trim: true },
    cloudinaryPublicId: { type: String, required: true, trim: true },
    originalUrl: { type: String, required: true, trim: true },
    format: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    bytes: { type: Number, required: true, min: 0 },
    width: { type: Number, required: true, min: 0 },
    height: { type: Number, required: true, min: 0 },
    originalFilename: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { _id: false }
);

const profileSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      required: true,
      unique: true,
      default: "owner",
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
      default: "My Archive",
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 280,
      default: "",
    },
    avatar: {
      type: photoAssetSubSchema,
      default: null,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export type ProfileDoc = InferSchemaType<typeof profileSchema>;

export const ProfileModel: Model<ProfileDoc> =
  (mongoose.models.Profile as Model<ProfileDoc> | undefined) ??
  mongoose.model<ProfileDoc>("Profile", profileSchema);
