import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "crypto";

const ENCRYPTED_PREFIX = "enc:v1:";

/**
 * So sánh chuỗi bí mật theo thời gian hằng số (chống Timing Attack khi xác thực CRON_SECRET / Webhook Secret).
 */
export function safeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Tự động che dấu mọi API Key / Access Token / Bot Token nhạy cảm khỏi log hoặc thông báo lỗi.
 */
export function redactSecrets(input: unknown): string {
  const raw =
    input instanceof Error ? input.message : typeof input === "string" ? input : String(input ?? "");
  return raw
    .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]")
    .replace(/secret=[^&\s"']+/gi, "secret=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\bEAA[A-Za-z0-9]{20,}\b/g, "EAA[REDACTED]")
    .replace(/bot\d{6,}:[A-Za-z0-9_-]{20,}/g, "bot[REDACTED]");
}

function getDerivedKey(): Buffer {
  const secret =
    process.env.TOKEN_ENCRYPTION_KEY ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "autoads-facebook-default-dev-secret-key";

  return createHash("sha256").update(secret).digest();
}

/**
 * Mã hóa chuỗi nhạy cảm (Facebook Access Token) bằng chuẩn AES-256-GCM trước khi lưu DB.
 */
export function encryptToken(plainText: string | null | undefined): string | null {
  if (!plainText) return null;
  const trimmed = plainText.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENCRYPTED_PREFIX)) return trimmed;

  const key = getDerivedKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);

  const encrypted = Buffer.concat([cipher.update(trimmed, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Giải mã Facebook Access Token khi gọi Graph API.
 * Tương thích ngược với dữ liệu plaintext cũ chưa mã hóa.
 */
export function decryptToken(storedValue: string | null | undefined): string | null {
  if (!storedValue) return null;
  if (!storedValue.startsWith(ENCRYPTED_PREFIX)) {
    return storedValue;
  }

  try {
    const payload = storedValue.slice(ENCRYPTED_PREFIX.length);
    const [ivB64, tagB64, dataB64] = payload.split(":");
    if (!ivB64 || !tagB64 || !dataB64) return null;

    const key = getDerivedKey();
    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(tagB64, "base64");
    const encrypted = Buffer.from(dataB64, "base64");

    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString("utf8");
  } catch (error) {
    console.error("[Crypto] Không thể giải mã Access Token:", redactSecrets(error));
    return null;
  }
}
