/**
 * Các hàm thuần túy (pure functions, không phụ thuộc DB) dùng chung cho đối soát SĐT,
 * nhận diện 4-5 số cuối ID Ads và chuẩn hóa tiếng Việt — dễ kiểm thử tự động (unit test).
 */

export function normalizeVietnameseBasic(input: string): string {
  return String(input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

/**
 * Chuẩn hóa số điện thoại Việt Nam về dạng 0xxxxxxxxx (VD: +84 912.345.678 -> 0912345678)
 */
export function normalizeVnPhone(raw: unknown): string | null {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  let normalized = digits;
  if (normalized.startsWith("84") && normalized.length >= 10 && normalized.length <= 12) {
    normalized = "0" + normalized.slice(2);
  }
  if (normalized.length < 9 || normalized.length > 11) return null;
  return normalized;
}

/**
 * Tách danh sách ID TKQC hoặc 4-5 số cuối ID Ads (VD: "0397, 0229, 30581" hoặc "act_1234560397")
 */
export function parseAssignedIdTokens(raw?: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((x) => x.trim().replace(/^act_/i, ""))
        .filter((x) => x.length >= 3)
    )
  );
}

/**
 * Kiểm tra đối xứng 2 chiều giữa ID đầy đủ (act_xxx / full Ad ID) và danh sách 4-5 số cuối ID Ads.
 */
export function adAccountMatchesAssignedIds(
  fbAccountId: string | null | undefined,
  assignedIds: string | null | undefined
): boolean {
  const tokens = parseAssignedIdTokens(assignedIds);
  if (tokens.length === 0 || !fbAccountId) return false;
  const clean = fbAccountId.trim().replace(/^act_/i, "");
  return tokens.some(
    (tok) =>
      clean === tok ||
      (tok.length >= 4 && clean.endsWith(tok)) ||
      (clean.length >= 4 && tok.endsWith(clean))
  );
}
