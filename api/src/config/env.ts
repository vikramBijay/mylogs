import "dotenv/config";
import { z } from "zod";

const bcryptHashPattern = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  ALLOWED_ORIGINS: z.string().default("http://localhost:3000"),
  MONGODB_URI: z.string().optional().default(""),
  MYLOG_OWNER_EMAIL: z.string().optional().default(""),
  MYLOG_OWNER_PASSWORD_HASH: z.string().optional().default(""),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]{3,40}$/)
    .default("mylog_session"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  SESSION_COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  SESSION_COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  LOGIN_MAX_ATTEMPTS_PER_IP: z.coerce.number().int().min(1).max(50).default(5),
  LOGIN_MAX_ATTEMPTS_GLOBAL: z.coerce.number().int().min(5).max(500).default(25),
  LOGIN_WINDOW_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(180).default(15),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(""),
  CLOUDINARY_API_KEY: z.string().optional().default(""),
  CLOUDINARY_API_SECRET: z.string().optional().default(""),
});

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  isProduction: boolean;
  port: number;
  allowedOrigins: string[];
  mongoUri: string;
  ownerEmail: string;
  ownerPasswordHash: string;
  sessionCookieName: string;
  sessionTtlMs: number;
  sessionCookieSameSite: "lax" | "strict" | "none";
  sessionCookieSecure: boolean;
  loginMaxAttemptsPerIp: number;
  loginMaxAttemptsGlobal: number;
  loginWindowMs: number;
  loginLockMs: number;
  cloudinary: {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
  };
  isDatabaseConfigured: boolean;
  isOwnerAuthConfigured: boolean;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = rawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid API environment configuration: ${details}`);
  }

  const raw = parsed.data;
  const isProduction = raw.NODE_ENV === "production";
  const allowedOrigins = raw.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const ownerEmail = raw.MYLOG_OWNER_EMAIL.trim().toLowerCase();
  const ownerPasswordHash = raw.MYLOG_OWNER_PASSWORD_HASH.trim();
  const hasValidOwnerEmail = ownerEmail.length > 0 && z.string().email().safeParse(ownerEmail).success;
  const hasValidHash = bcryptHashPattern.test(ownerPasswordHash);

  if (ownerPasswordHash.length > 0 && !hasValidHash) {
    throw new Error(
      "MYLOG_OWNER_PASSWORD_HASH is not a valid bcrypt hash. Generate one with `npm run hash-password`."
    );
  }

  const sessionCookieSameSite = raw.SESSION_COOKIE_SAMESITE;
  const sessionCookieSecure =
    raw.SESSION_COOKIE_SECURE !== undefined
      ? raw.SESSION_COOKIE_SECURE === "true"
      : isProduction || sessionCookieSameSite === "none";

  if (sessionCookieSameSite === "none" && !sessionCookieSecure) {
    throw new Error(
      "SESSION_COOKIE_SAMESITE=none requires SESSION_COOKIE_SECURE=true (HTTPS)."
    );
  }

  return {
    nodeEnv: raw.NODE_ENV,
    isProduction,
    port: raw.PORT,
    allowedOrigins,
    mongoUri: raw.MONGODB_URI.trim(),
    ownerEmail,
    ownerPasswordHash,
    sessionCookieName: raw.SESSION_COOKIE_NAME,
    sessionTtlMs: raw.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    sessionCookieSameSite,
    sessionCookieSecure,
    loginMaxAttemptsPerIp: raw.LOGIN_MAX_ATTEMPTS_PER_IP,
    loginMaxAttemptsGlobal: raw.LOGIN_MAX_ATTEMPTS_GLOBAL,
    loginWindowMs: raw.LOGIN_WINDOW_MINUTES * 60 * 1000,
    loginLockMs: raw.LOGIN_LOCK_MINUTES * 60 * 1000,
    cloudinary: {
      cloudName: raw.CLOUDINARY_CLOUD_NAME.trim(),
      apiKey: raw.CLOUDINARY_API_KEY.trim(),
      apiSecret: raw.CLOUDINARY_API_SECRET.trim(),
    },
    isDatabaseConfigured: raw.MONGODB_URI.trim().length > 0,
    isOwnerAuthConfigured: hasValidOwnerEmail && hasValidHash,
  };
}

let cachedConfig: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}
