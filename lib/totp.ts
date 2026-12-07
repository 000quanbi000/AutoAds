import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import QRCode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/**
 * Tạo chuỗi bí mật Base32 ngẫu nhiên chuẩn 160-bit cho Google Authenticator
 */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/**
 * Sinh mã OTP 6 chữ số theo chuẩn RFC 6238 (SHA-1, bước 30 giây)
 */
function generateTotpAtCounter(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter), 0);

  const hmac = createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1_000_000).padStart(6, "0");
}

/**
 * Xác minh mã 6 số từ Google Authenticator (cho phép lệch ±1 chu kỳ = ±30 giây)
 */
export function verifyTotpToken(secretBase32: string, rawToken: string, window = 1): boolean {
  const token = String(rawToken || "").replace(/\s+/g, "").trim();
  if (!/^\d{6}$/.test(token)) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / 30);
  const tokenBuf = Buffer.from(token, "utf8");

  for (let delta = -window; delta <= window; delta++) {
    const expected = generateTotpAtCounter(secretBase32, currentCounter + delta);
    const expectedBuf = Buffer.from(expected, "utf8");
    if (expectedBuf.length === tokenBuf.length && timingSafeEqual(expectedBuf, tokenBuf)) {
      return true;
    }
  }
  return false;
}

/**
 * Tạo URI otpauth:// và ảnh QR Data URL để quét trực tiếp bằng Google Authenticator
 */
export async function generateTotpQrData(email: string, secretBase32: string): Promise<{
  otpauthUrl: string;
  qrDataUrl: string;
}> {
  const issuer = "AutoAds Facebook";
  const label = `${issuer}:${email}`;
  const otpauthUrl =
    `otpauth://totp/${encodeURIComponent(label)}` +
    `?secret=${encodeURIComponent(secretBase32)}` +
    `&issuer=${encodeURIComponent(issuer)}` +
    `&algorithm=SHA1&digits=6&period=30`;

  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
    width: 220,
    margin: 2,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  return { otpauthUrl, qrDataUrl };
}
