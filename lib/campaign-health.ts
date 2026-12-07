import { normalizeVietnameseText } from "@/lib/sheet-report";

export type HealthGrade = "A" | "B" | "C" | "D";

export interface CampaignHealthEvaluation {
  score: number; // 0..100
  grade: HealthGrade;
  gradeLabel: string;
  actionHint: string;
  reasons: string[];
}

export interface StaffProfileTag {
  label: string;
  keywords: string[];
}

const DEFAULT_USD_TO_VND = Number(process.env.USD_TO_VND_RATE || 25500);

function matchToken(normName: string, rawKw: string): boolean {
  const kw = normalizeVietnameseText(rawKw);
  if (!kw) return false;
  if (kw.length <= 3) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(normName);
  }
  return normName.includes(kw);
}

export function detectBranchCode(campaignName: string): "HN" | "HCM" | "OTHER" {
  const norm = normalizeVietnameseText(campaignName);
  if (matchToken(norm, "tc2")) return "HCM";
  if (matchToken(norm, "hn")) return "HN";
  return "OTHER";
}

export function detectStaffTag(
  campaignName: string,
  staffProfiles: StaffProfileTag[]
): string {
  const norm = normalizeVietnameseText(campaignName);
  for (const st of staffProfiles) {
    if (st.keywords.some((kw) => matchToken(norm, kw))) {
      return st.label;
    }
  }
  return "Chưa gắn NV";
}

export function evaluateCampaignHealth(params: {
  spend: number;
  conversions: number;
  cpa: number;
  frequency: number;
  ctr: number;
  cpm: number;
  currency?: string;
}): CampaignHealthEvaluation {
  const isUsd = (params.currency || "VND").toUpperCase() === "USD";
  const spendVnd = isUsd ? params.spend * DEFAULT_USD_TO_VND : params.spend;
  const cpaVnd = isUsd ? params.cpa * DEFAULT_USD_TO_VND : params.cpa;
  const cpmVnd = isUsd ? params.cpm * DEFAULT_USD_TO_VND : params.cpm;

  let score = 80;
  const reasons: string[] = [];

  // 1. Đánh giá CP/BĐTT
  if (params.conversions > 0) {
    if (cpaVnd <= 400_000) {
      score += 15;
      reasons.push("CP/BĐTT rất tốt (≤ 400k)");
    } else if (cpaVnd <= 650_000) {
      score += 5;
      reasons.push("CP/BĐTT ổn định");
    } else if (cpaVnd > 700_000) {
      score -= 25;
      reasons.push("CP/BĐTT cao (> 700k)");
    }
  } else {
    if (spendVnd > 800_000) {
      score -= 35;
      reasons.push("Tiêu > 800k chưa có BĐTT");
    } else if (spendVnd > 400_000) {
      score -= 15;
      reasons.push("Tiêu > 400k chưa có BĐTT");
    }
  }

  // 2. Đánh giá Tần suất (Mỏi bài / Creative Fatigue)
  if (params.frequency >= 3.5) {
    score -= 30;
    reasons.push(`Mỏi bài nặng (Freq ${params.frequency.toFixed(2)})`);
  } else if (params.frequency >= 2.5) {
    score -= 15;
    reasons.push(`Sắp mỏi bài (Freq ${params.frequency.toFixed(2)})`);
  }

  // 3. Đánh giá CTR
  if (params.ctr >= 2.5) {
    score += 10;
    reasons.push(`CTR cao (${params.ctr.toFixed(2)}%)`);
  } else if (params.ctr > 0 && params.ctr < 1.0) {
    score -= 15;
    reasons.push(`CTR thấp (${params.ctr.toFixed(2)}%)`);
  }

  // 4. Đánh giá CPM
  if (cpmVnd > 250_000) {
    score -= 10;
    reasons.push("CPM cao (> 250k)");
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  if (score >= 85 && params.conversions > 0) {
    return {
      score,
      grade: "A",
      gradeLabel: "A • Nên Scale",
      actionHint: "Hiệu quả cao — có thể nhân bản hoặc tăng ngân sách",
      reasons: reasons.length > 0 ? reasons : ["Chỉ số rất tốt"],
    };
  }
  if (score >= 65) {
    return {
      score,
      grade: "B",
      gradeLabel: "B • Khỏe mạnh",
      actionHint: "Đang chạy ổn định — tiếp tục theo dõi",
      reasons: reasons.length > 0 ? reasons : ["Hoạt động bình thường"],
    };
  }
  if (score >= 45) {
    return {
      score,
      grade: "C",
      gradeLabel: "C • Theo dõi",
      actionHint: "Có dấu hiệu giảm hiệu suất / sắp mỏi bài — chuẩn bị content thay thế",
      reasons: reasons.length > 0 ? reasons : ["Cần theo dõi thêm"],
    };
  }
  return {
    score,
    grade: "D",
    gradeLabel: "D • Cần xử lý",
    actionHint: "Chi phí cao hoặc mỏi bài nặng — nên thay bài / tối ưu ngay",
    reasons: reasons.length > 0 ? reasons : ["Hiệu quả thấp"],
  };
}
