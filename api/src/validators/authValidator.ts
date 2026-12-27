import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string({ message: "Email is required." })
    .trim()
    .min(1, "Email is required.")
    .max(254, "Email is too long.")
    .email("Enter a valid email address."),
  password: z
    .string({ message: "Password is required." })
    .min(1, "Password is required.")
    .max(256, "Password is too long."),
});

export type LoginInput = z.infer<typeof loginSchema>;
