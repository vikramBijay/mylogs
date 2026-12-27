import bcrypt from "bcryptjs";
import type { CookieOptions } from "express";
import type { AppConfig } from "../config/env.js";
import { connectToDatabase } from "../config/db.js";
import { SessionModel } from "../models/Session.js";
import { ApiError } from "../utils/apiError.js";
import {
  generateSessionToken,
  hashSha256,
  timingSafeEqualStrings,
} from "../utils/crypto.js";

export interface SessionRecord {
  tokenHash: string;
  ownerEmail: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
}

export interface SessionRepository {
  create(record: SessionRecord): Promise<void>;
  findActiveByTokenHash(tokenHash: string, now: Date): Promise<SessionRecord | null>;
  touch(tokenHash: string, lastUsedAt: Date, expiresAt: Date): Promise<void>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
}

export function createMongoSessionRepository(mongoUri: string): SessionRepository {
  return {
    async create(record) {
      await connectToDatabase(mongoUri);
      await SessionModel.create({
        tokenHash: record.tokenHash,
        ownerEmail: record.ownerEmail,
        lastUsedAt: record.lastUsedAt,
        expiresAt: record.expiresAt,
      });
    },
    async findActiveByTokenHash(tokenHash, now) {
      await connectToDatabase(mongoUri);
      const doc = await SessionModel.findOne({
        tokenHash,
        expiresAt: { $gt: now },
      }).lean();
      if (!doc) {
        return null;
      }
      return {
        tokenHash: doc.tokenHash,
        ownerEmail: doc.ownerEmail,
        createdAt: doc.createdAt ?? doc.lastUsedAt,
        lastUsedAt: doc.lastUsedAt,
        expiresAt: doc.expiresAt,
      };
    },
    async touch(tokenHash, lastUsedAt, expiresAt) {
      await connectToDatabase(mongoUri);
      await SessionModel.updateOne(
        { tokenHash },
        { $set: { lastUsedAt, expiresAt } }
      );
    },
    async deleteByTokenHash(tokenHash) {
      await connectToDatabase(mongoUri);
      await SessionModel.deleteOne({ tokenHash });
    },
  };
}

// Valid bcrypt hash of a random placeholder string so mismatched emails still incur bcrypt cost.
const DUMMY_BCRYPT_HASH =
  "$2b$12$CwTycUXWue0Thq9StjUM0uJ8u4o1P1r3W0x6W9k6W1Q8E1z0k0z0K";

const SLIDING_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export class AuthService {
  private readonly config: AppConfig;
  private readonly sessions: SessionRepository;

  constructor(config: AppConfig, sessions: SessionRepository) {
    this.config = config;
    this.sessions = sessions;
  }

  public ensureConfigured(): void {
    if (!this.config.isOwnerAuthConfigured) {
      throw new ApiError(
        503,
        "AUTH_NOT_CONFIGURED",
        "Cloud sign-in is not configured on the server yet."
      );
    }
  }

  public async verifyOwnerCredentials(email: string, password: string): Promise<boolean> {
    this.ensureConfigured();

    const normalizedEmail = email.trim().toLowerCase();
    const emailMatches = timingSafeEqualStrings(normalizedEmail, this.config.ownerEmail);
    const hashToCheck = emailMatches ? this.config.ownerPasswordHash : DUMMY_BCRYPT_HASH;
    const passwordMatches = await bcrypt.compare(password, hashToCheck);

    return emailMatches && passwordMatches;
  }

  public async createSession(): Promise<{ rawToken: string; session: SessionRecord }> {
    this.ensureConfigured();

    const rawToken = generateSessionToken();
    const now = new Date();
    const session: SessionRecord = {
      tokenHash: hashSha256(rawToken),
      ownerEmail: this.config.ownerEmail,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: new Date(now.getTime() + this.config.sessionTtlMs),
    };

    await this.sessions.create(session);
    return { rawToken, session };
  }

  public async resolveSession(rawToken: string | undefined): Promise<{
    session: SessionRecord;
    shouldRefreshCookie: boolean;
  } | null> {
    if (!rawToken || rawToken.length < 20) {
      return null;
    }

    const tokenHash = hashSha256(rawToken);
    const now = new Date();
    const session = await this.sessions.findActiveByTokenHash(tokenHash, now);
    if (!session) {
      return null;
    }

    // Reject sessions if owner email config was rotated
    if (!this.config.ownerEmail || !timingSafeEqualStrings(session.ownerEmail, this.config.ownerEmail)) {
      return null;
    }

    let shouldRefreshCookie = false;
    if (now.getTime() - session.lastUsedAt.getTime() >= SLIDING_REFRESH_INTERVAL_MS) {
      const nextExpiry = new Date(now.getTime() + this.config.sessionTtlMs);
      session.lastUsedAt = now;
      session.expiresAt = nextExpiry;
      await this.sessions.touch(tokenHash, now, nextExpiry);
      shouldRefreshCookie = true;
    }

    return { session, shouldRefreshCookie };
  }

  public async revokeSession(rawToken: string | undefined): Promise<void> {
    if (!rawToken || rawToken.length < 20) {
      return;
    }
    await this.sessions.deleteByTokenHash(hashSha256(rawToken));
  }

  public buildSessionCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.sessionCookieSecure,
      sameSite: this.config.sessionCookieSameSite,
      path: "/",
      maxAge: this.config.sessionTtlMs,
    };
  }

  public buildClearCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.config.sessionCookieSecure,
      sameSite: this.config.sessionCookieSameSite,
      path: "/",
    };
  }
}
