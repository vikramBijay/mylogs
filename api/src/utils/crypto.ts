import crypto from "node:crypto";

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashSha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");

  // Always run timingSafeEqual over equal-length buffers
  const maxLength = Math.max(bufA.length, bufB.length, 1);
  const paddedA = Buffer.alloc(maxLength);
  const paddedB = Buffer.alloc(maxLength);
  bufA.copy(paddedA);
  bufB.copy(paddedB);

  const bytesEqual = crypto.timingSafeEqual(paddedA, paddedB);
  return bytesEqual && bufA.length === bufB.length;
}
