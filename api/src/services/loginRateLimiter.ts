import type { AppConfig } from "../config/env.js";
import { connectToDatabase } from "../config/db.js";
import { LoginAttemptModel } from "../models/LoginAttempt.js";
import { hashSha256 } from "../utils/crypto.js";

export interface RateLimitState {
  key: string;
  count: number;
  windowStartedAt: Date;
  lockedUntil: Date | null;
  expiresAt: Date;
}

export interface LoginAttemptRepository {
  findByKey(key: string): Promise<RateLimitState | null>;
  save(state: RateLimitState): Promise<void>;
  deleteByKey(key: string): Promise<void>;
}

export function createMongoLoginAttemptRepository(
  mongoUri: string
): LoginAttemptRepository {
  return {
    async findByKey(key) {
      await connectToDatabase(mongoUri);
      const doc = await LoginAttemptModel.findOne({ key }).lean();
      if (!doc) {
        return null;
      }
      return {
        key: doc.key,
        count: doc.count,
        windowStartedAt: doc.windowStartedAt,
        lockedUntil: doc.lockedUntil ?? null,
        expiresAt: doc.expiresAt,
      };
    },
    async save(state) {
      await connectToDatabase(mongoUri);
      await LoginAttemptModel.updateOne(
        { key: state.key },
        {
          $set: {
            count: state.count,
            windowStartedAt: state.windowStartedAt,
            lockedUntil: state.lockedUntil,
            expiresAt: state.expiresAt,
          },
        },
        { upsert: true }
      );
    },
    async deleteByKey(key) {
      await connectToDatabase(mongoUri);
      await LoginAttemptModel.deleteOne({ key });
    },
  };
}

export interface LimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export class LoginRateLimiter {
  private readonly config: AppConfig;
  private readonly repo: LoginAttemptRepository;

  constructor(config: AppConfig, repo: LoginAttemptRepository) {
    this.config = config;
    this.repo = repo;
  }

  private ipKey(ip: string): string {
    return `ip:${hashSha256(ip || "unknown")}`;
  }

  private async checkSingleKey(key: string, now: Date): Promise<LimitCheckResult> {
    const state = await this.repo.findByKey(key);
    if (!state || !state.lockedUntil) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    const remainingMs = state.lockedUntil.getTime() - now.getTime();
    if (remainingMs <= 0) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)),
    };
  }

  private async incrementKey(key: string, maxAttempts: number, now: Date): Promise<void> {
    const existing = await this.repo.findByKey(key);
    const windowExpired =
      !existing || now.getTime() - existing.windowStartedAt.getTime() >= this.config.loginWindowMs;

    const windowStartedAt = windowExpired ? now : existing.windowStartedAt;
    const count = windowExpired ? 1 : existing.count + 1;
    const shouldLock = count >= maxAttempts;
    const lockedUntil = shouldLock ? new Date(now.getTime() + this.config.loginLockMs) : null;
    const expiresAt = new Date(
      Math.max(
        windowStartedAt.getTime() + this.config.loginWindowMs,
        lockedUntil ? lockedUntil.getTime() : 0
      )
    );

    await this.repo.save({
      key,
      count,
      windowStartedAt,
      lockedUntil,
      expiresAt,
    });
  }

  public async check(ip: string): Promise<LimitCheckResult> {
    const now = new Date();
    const [ipResult, globalResult] = await Promise.all([
      this.checkSingleKey(this.ipKey(ip), now),
      this.checkSingleKey("global", now),
    ]);

    if (!ipResult.allowed) {
      return ipResult;
    }
    return globalResult;
  }

  public async recordFailure(ip: string): Promise<void> {
    const now = new Date();
    await Promise.all([
      this.incrementKey(this.ipKey(ip), this.config.loginMaxAttemptsPerIp, now),
      this.incrementKey("global", this.config.loginMaxAttemptsGlobal, now),
    ]);
  }

  public async resetIp(ip: string): Promise<void> {
    await this.repo.deleteByKey(this.ipKey(ip));
  }
}
