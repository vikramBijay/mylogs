import mongoose, { type InferSchemaType, type Model } from "mongoose";

const postPhotoSchema = new mongoose.Schema(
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

const postSchema = new mongoose.Schema(
  {
    clientId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    caption: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },
    originalUploadDate: {
      type: Date,
      required: true,
    },
    photos: {
      type: [postPhotoSchema],
      required: true,
      validate: {
        validator: (items: unknown[]) => Array.isArray(items) && items.length >= 1 && items.length <= 20,
        message: "A post must contain between 1 and 20 photos.",
      },
    },
    deletedAt: {
      type: Date,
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

postSchema.index({ deletedAt: 1, originalUploadDate: -1 });
postSchema.index({ updatedAt: -1 });

export type PostDoc = InferSchemaType<typeof postSchema>;

export const PostModel: Model<PostDoc> =
  (mongoose.models.Post as Model<PostDoc> | undefined) ??
  mongoose.model<PostDoc>("Post", postSchema);
