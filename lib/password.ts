import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const PREFIX = "scrypt:";

export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plainPassword.trim(), salt, 64).toString("hex");
  return `${PREFIX}${salt}:${derived}`;
}

export function verifyPassword(plainPassword: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith(PREFIX)) return false;
  const parts = storedHash.slice(PREFIX.length).split(":");
  if (parts.length !== 2) return false;

  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  try {
    const derived = scryptSync(plainPassword.trim(), salt, 64);
    const stored = Buffer.from(hashHex, "hex");
    if (derived.length !== stored.length) return false;
    return timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}
