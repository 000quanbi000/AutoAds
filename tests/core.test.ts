import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { encryptToken, decryptToken, safeEqual, redactSecrets } from "../lib/crypto.ts";
import {
  normalizeVnPhone,
  parseAssignedIdTokens,
  adAccountMatchesAssignedIds,
  normalizeVietnameseBasic,
} from "../lib/attribution-utils.ts";

describe("Security & Crypto (lib/crypto.ts)", () => {
  it("encrypts and decrypts tokens symmetrically with AES-256-GCM", () => {
    const raw = "EAAGm0PX4ZCpsBA1234567890SecretTokenValue";
    const enc = encryptToken(raw);
    assert.ok(enc && enc.startsWith("enc:v1:"));
    assert.notEqual(enc, raw);
    assert.equal(decryptToken(enc), raw);
  });

  it("preserves backward compatibility for legacy plaintext tokens", () => {
    assert.equal(decryptToken("legacy_plain_token"), "legacy_plain_token");
    assert.equal(decryptToken(null), null);
  });

  it("compares secrets safely in constant time", () => {
    assert.equal(safeEqual("my-cron-secret-123", "my-cron-secret-123"), true);
    assert.equal(safeEqual("my-cron-secret-123", "my-cron-secret-124"), false);
    assert.equal(safeEqual("short", "longer-secret"), false);
    assert.equal(safeEqual("", ""), false);
  });

  it("redacts Facebook, Telegram, Bearer, and query tokens from error messages", () => {
    const leaked =
      "Failed https://graph.facebook.com/v20.0/me?access_token=EAA1234567890123456789012345 and bot1234567:AAHxxxxxxxxxxxxxxxxxxxxxxxx and Bearer eyJhbGciOiJIUzI1NiJ9";
    const safe = redactSecrets(leaked);
    assert.ok(!safe.includes("EAA1234567890123456789012345"));
    assert.ok(!safe.includes("AAHxxxxxxxxxxxxxxxxxxxxxxxx"));
    assert.ok(!safe.includes("eyJhbGciOiJIUzI1NiJ9"));
    assert.ok(safe.includes("[REDACTED]"));
  });
});

describe("Phone & ID Ads Attribution (lib/attribution-utils.ts)", () => {
  it("normalizes Vietnamese phone numbers accurately", () => {
    assert.equal(normalizeVnPhone("+84 912.345.678"), "0912345678");
    assert.equal(normalizeVnPhone("84987654321"), "0987654321");
    assert.equal(normalizeVnPhone("0901-222-333"), "0901222333");
    assert.equal(normalizeVnPhone("12345"), null);
    assert.equal(normalizeVnPhone(""), null);
  });

  it("parses and matches 4-5 digit Ad ID suffixes symmetrically with full IDs", () => {
    const tokens = parseAssignedIdTokens("0397, 0229; act_12345630581");
    assert.deepEqual(tokens, ["0397", "0229", "12345630581"]);

    // Full ID matches 4-digit suffix in staff config
    assert.equal(adAccountMatchesAssignedIds("120214567890120397", "0397, 0229"), true);
    assert.equal(adAccountMatchesAssignedIds("act_9988770229", "0397, 0229"), true);

    // 4-digit input matches full ID in staff config (symmetric)
    assert.equal(adAccountMatchesAssignedIds("0397", "120214567890120397"), true);

    // Non-matching IDs return false
    assert.equal(adAccountMatchesAssignedIds("120214567890129999", "0397, 0229"), false);
    assert.equal(adAccountMatchesAssignedIds("0397", ""), false);
  });

  it("normalizes Vietnamese diacritics and đ/Đ consistently", () => {
    assert.equal(normalizeVietnameseBasic("Đình Đức HN - Nâng Mũi"), "dinh duc hn - nang mui");
  });
});
