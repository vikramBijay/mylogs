import mongoose, { type InferSchemaType, type Model } from "mongoose";

const syncReceiptSchema = new mongoose.Schema(
  {
    opId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    entityType: {
      type: String,
      required: true,
      enum: ["profile", "post"],
    },
    entityId: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      enum: ["upsert", "update", "delete"],
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

syncReceiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type SyncReceiptDoc = InferSchemaType<typeof syncReceiptSchema>;

export const SyncReceiptModel: Model<SyncReceiptDoc> =
  (mongoose.models.SyncReceipt as Model<SyncReceiptDoc> | undefined) ??
  mongoose.model<SyncReceiptDoc>("SyncReceipt", syncReceiptSchema);
