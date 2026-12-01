import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ENCRYPTED_PREFIX = "enc:v1:";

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
    console.error("[Crypto] Không thể giải mã Access Token:", error);
    return null;
  }
}
