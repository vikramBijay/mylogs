import { z } from "zod";

export const safeIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{8,80}$/, "Invalid identifier format.");

export const cloudinaryPublicIdSchema = z
  .string()
  .trim()
  .min(6)
  .max(200)
  .regex(/^mylog\/[A-Za-z0-9/_-]+$/, "Asset public ID must belong to the mylog/ namespace.");

export const photoAssetSchema = z.object({
  clientId: safeIdSchema,
  cloudinaryPublicId: cloudinaryPublicIdSchema,
  originalUrl: z
    .string()
    .trim()
    .url()
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com";
      } catch {
        return false;
      }
    }, "Original URL must be an HTTPS Cloudinary delivery URL."),
  format: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9]+$/),
  mimeType: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^image\/[A-Za-z0-9.+-]+$/, "Only image MIME types are allowed."),
  bytes: z.number().int().min(1).max(50 * 1024 * 1024),
  width: z.number().int().min(1).max(30000),
  height: z.number().int().min(1).max(30000),
  originalFilename: z.string().trim().min(1).max(200),
});

export const updateProfileSchema = z.object({
  opId: safeIdSchema.optional(),
  name: z.string().trim().min(1, "Name cannot be empty.").max(80).optional(),
  bio: z.string().trim().max(280).optional(),
  avatar: photoAssetSchema.nullable().optional(),
});

export const upsertPostSchema = z.object({
  opId: safeIdSchema.optional(),
  clientId: safeIdSchema,
  caption: z.string().trim().max(2000).optional().default(""),
  originalUploadDate: z.string().datetime({ offset: true }),
  photos: z.array(photoAssetSchema).min(1).max(20),
});

export const updatePostSchema = z.object({
  opId: safeIdSchema.optional(),
  caption: z.string().trim().max(2000),
});

export const deletePostQuerySchema = z.object({
  opId: safeIdSchema.optional(),
});

export const uploadSignSchema = z.object({
  scope: z.enum(["avatar", "post"]),
  postClientId: safeIdSchema.optional(),
  photoClientId: safeIdSchema,
});

export const syncQuerySchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
});

export type PhotoAssetInput = z.infer<typeof photoAssetSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpsertPostInput = z.infer<typeof upsertPostSchema>;
