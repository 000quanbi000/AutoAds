import { db } from "@/lib/db";
import { decryptToken } from "@/lib/crypto";
import type { CpaViolationItem } from "@/lib/notifications";
import {
  renderHourlyReportPng,
  type ReportImageServiceRow,
  type ReportImageStaffBlock,
} from "@/lib/report-image";

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function sendRawTelegramMessage(
  botToken: string,
  chatId: string,
  htmlText: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cleanToken = botToken.trim();
    const cleanChatId = chatId.trim();
    if (!cleanToken || !cleanChatId) {
      return { ok: false, error: "Thiếu Bot Token hoặc Chat ID." };
    }

    const res = await fetch(`https://api.telegram.org/bot${cleanToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: cleanChatId,
        text: htmlText.slice(0, 4000),
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.description || `Telegram API HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Lỗi kết nối Telegram API.",
    };
  }
}

export async function sendRawTelegramPhoto(
  botToken: string,
  chatId: string,
  pngBuffer: Buffer,
  caption: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const cleanToken = botToken.trim();
    const cleanChatId = chatId.trim();
    if (!cleanToken || !cleanChatId) {
      return { ok: false, error: "Thiếu Bot Token hoặc Chat ID." };
    }

    const form = new FormData();
    form.append("chat_id", cleanChatId);
    form.append("caption", caption.slice(0, 1000));
    form.append("parse_mode", "HTML");
    const uint8 = new Uint8Array(pngBuffer);
    form.append("photo", new Blob([uint8], { type: "image/png" }), "autoads-report.png");

    const res = await fetch(`https://api.telegram.org/bot${cleanToken}/sendPhoto`, {
      method: "POST",
      body: form,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.description || `Telegram sendPhoto HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Lỗi kết nối Telegram sendPhoto.",
    };
  }
}

/**
 * Lấy danh sách các kênh Telegram đang bật (từ DB + fallback biến môi trường)
 */
async function getActiveTelegramTargets(
  type: "cpa" | "hourly" | "health",
  ownerId?: string
): Promise<Array<{ botToken: string; chatId: string }>> {
  const targets: Array<{ botToken: string; chatId: string }> = [];
  const seen = new Set<string>();

  try {
    const configs = await db.telegramConfig.findMany({
      where: {
        enabled: true,
        ...(ownerId ? { ownerId } : {}),
        ...(type === "cpa"
          ? { notifyCpa: true }
          : type === "hourly"
          ? { notifyHourly: true }
          : { notifyHealth: true }),
      },
    });

    for (const c of configs) {
      const plainToken = decryptToken(c.botToken);
      if (!plainToken || !c.chatId) continue;
      const key = `${plainToken}:${c.chatId}`;
      if (!seen.has(key)) {
        seen.add(key);
        targets.push({ botToken: plainToken, chatId: c.chatId });
      }
    }
  } catch {
    // ignore DB errors
  }

  // Fallback biến môi trường Vercel (nếu có khai báo TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID)
  if (targets.length === 0 && process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
    targets.push({
      botToken: process.env.TELEGRAM_BOT_TOKEN.trim(),
      chatId: process.env.TELEGRAM_CHAT_ID.trim(),
    });
  }

  return targets;
}

/**
 * Gửi cảnh báo CPA cao / Chi tiêu cao chưa có BĐTT sang Telegram
 */
export async function sendCpaAlertToTelegram(
  violations: CpaViolationItem[],
  thresholds: { highCpaVnd: number; noPurchaseSpendVnd: number },
  ownerId?: string
): Promise<{ sent: number; failed: number }> {
  if (violations.length === 0) return { sent: 0, failed: 0 };
  const targets = await getActiveTelegramTargets("cpa", ownerId);
  if (targets.length === 0) return { sent: 0, failed: 0 };

  const nowStr = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  const lines: string[] = [
    `🚨 <b>[AutoAds] Cảnh báo ${violations.length} chiến dịch đang chạy vượt ngưỡng</b>`,
    `🕒 <i>${escapeHtml(nowStr)}</i>`,
    `⚙️ Ngưỡng: CP/BĐTT &gt; ${thresholds.highCpaVnd.toLocaleString("vi-VN")}đ | Tiêu &gt; ${thresholds.noPurchaseSpendVnd.toLocaleString("vi-VN")}đ &amp; 0 BĐTT`,
    "",
  ];

  for (const v of violations.slice(0, 15)) {
    const unit = v.currency === "USD" ? " USD" : "đ";
    const spendText = `${Math.round(v.spend).toLocaleString("vi-VN")}${unit}`;
    const cpaText = v.cpa > 0 ? `${Math.round(v.cpa).toLocaleString("vi-VN")}${unit}` : "0 BĐTT";
    lines.push(
      `• <b>${escapeHtml(v.campaignName)}</b>`,
      `  └ ${escapeHtml(v.adAccountName)} | Tiêu: <b>${spendText}</b> | MSG: ${v.messagingConversations} | BĐTT: <b>${v.conversions}</b> | ${escapeHtml(cpaText)}`
    );
  }

  if (violations.length > 15) {
    lines.push(`\n<i>...và ${violations.length - 15} chiến dịch khác trên hệ thống.</i>`);
  }

  const text = lines.join("\n");
  let sent = 0;
  let failed = 0;
  for (const t of targets) {
    const r = await sendRawTelegramMessage(t.botToken, t.chatId, text);
    if (r.ok) sent++;
    else failed++;
  }
  return { sent, failed };
}

/**
 * Gửi ảnh PNG báo cáo tổng hợp khung giờ (17h / 24h) sang Telegram (đúng mẫu bảng tổng + lưới 2 cột từng nhân viên)
 */
export async function sendExecutiveReportImageToTelegram(params: {
  timeSlot: "17h" | "24h";
  title: string;
  subtitle: string;
  branchLabel: string;
  totalByService: ReportImageServiceRow[];
  grandTotal: { msg: number; spend: number; purchases: number };
  staffBlocks: ReportImageStaffBlock[];
  ownerId?: string;
}): Promise<{ sent: number; failed: number; error?: string }> {
  if (params.totalByService.length === 0) {
    return { sent: 0, failed: 0, error: "Chưa có dữ liệu cho mốc khung giờ này." };
  }
  const targets = await getActiveTelegramTargets("hourly", params.ownerId);
  if (targets.length === 0) {
    return {
      sent: 0,
      failed: 0,
      error: "Chưa cấu hình Telegram Bot (hãy vào trang Cài đặt dán Bot Token & Chat ID).",
    };
  }

  const caption =
    `📊 <b>${escapeHtml(params.title)}</b>\n` +
    `🗓 ${escapeHtml(params.subtitle)}\n` +
    `💰 Tổng chi tiêu: <b>${Math.round(params.grandTotal.spend).toLocaleString("vi-VN")}đ</b> | ` +
    `💬 ${params.grandTotal.msg.toLocaleString("vi-VN")} MSG | ` +
    `🛒 <b>${params.grandTotal.purchases.toLocaleString("vi-VN")} BĐTT</b>`;

  let pngBuffer: Buffer | null = null;
  try {
    pngBuffer = await renderHourlyReportPng({
      title: params.title,
      subtitle: params.subtitle,
      branchLabel: params.branchLabel,
      timeSlot: params.timeSlot,
      totalByService: params.totalByService,
      grandTotal: params.grandTotal,
      staffBlocks: params.staffBlocks,
    });
  } catch (err) {
    console.error("[Telegram Report Image] Lỗi render PNG:", err);
  }

  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;

  for (const t of targets) {
    const res = pngBuffer
      ? await sendRawTelegramPhoto(t.botToken, t.chatId, pngBuffer, caption)
      : await sendRawTelegramMessage(t.botToken, t.chatId, caption);
    if (res.ok) sent++;
    else {
      failed++;
      lastError = res.error;
    }
  }

  return { sent, failed, error: lastError };
}

function resolveBranchBucket(
  branchFilter?: string | null,
  nameHint?: string | null
): "HN" | "HCM" | "OTHER" {
  const b = (branchFilter || "").toUpperCase();
  if (b === "HN") return "HN";
  if (b === "HCM" || b === "TC2") return "HCM";

  const norm = String(nameHint || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (norm.includes("tc2") || norm.includes("hcm") || norm.includes("sg") || norm.includes("sai gon")) {
    return "HCM";
  }
  if (norm.includes("hn") || norm.includes("ha noi")) {
    return "HN";
  }
  return "OTHER";
}

function buildBranchReportData(
  list: Array<{
    profileName?: string;
    sheetTabName: string;
    branchFilter?: string;
    items: Array<{ serviceName: string; msg: number; spend: number; purchases: number }>;
  }>
) {
  const svcMap = new Map<string, ReportImageServiceRow>();
  const staffBlocks: ReportImageStaffBlock[] = [];

  for (const r of list) {
    const staffName = r.profileName || r.sheetTabName;
    const rows = r.items
      .map((i) => ({
        serviceName: i.serviceName,
        msg: i.msg || 0,
        spend: i.spend || 0,
        purchases: i.purchases || 0,
      }))
      .filter((i) => i.spend > 0 || i.msg > 0 || i.purchases > 0)
      .sort((a, b) => b.spend - a.spend);

    if (rows.length === 0) continue;

    for (const row of rows) {
      const cur = svcMap.get(row.serviceName) || {
        serviceName: row.serviceName,
        msg: 0,
        spend: 0,
        purchases: 0,
      };
      cur.msg += row.msg;
      cur.spend += row.spend;
      cur.purchases += row.purchases;
      svcMap.set(row.serviceName, cur);
    }

    staffBlocks.push({
      staffName,
      rows,
      totalMsg: rows.reduce((s, i) => s + i.msg, 0),
      totalSpend: rows.reduce((s, i) => s + i.spend, 0),
      totalPurchases: rows.reduce((s, i) => s + i.purchases, 0),
    });
  }

  const totalByService = Array.from(svcMap.values()).sort((a, b) => b.spend - a.spend);
  const grandTotal = totalByService.reduce(
    (acc, r) => ({
      msg: acc.msg + r.msg,
      spend: acc.spend + r.spend,
      purchases: acc.purchases + r.purchases,
    }),
    { msg: 0, spend: 0, purchases: 0 }
  );
  staffBlocks.sort((a, b) => b.totalSpend - a.totalSpend);

  return { totalByService, grandTotal, staffBlocks };
}

/**
 * Gửi tự động 2 ẢNH báo cáo khung giờ (17h / 24h) về Telegram:
 * - Ảnh 1: Cơ sở Hà Nội (HN)
 * - Ảnh 2: Cơ sở Sài Gòn / TP.HCM (TC2)
 */
export async function sendHourlySummaryToTelegram(params: {
  timeSlot: "17h" | "24h";
  dateStr: string;
  results: Array<{
    profileName?: string;
    sheetTabName: string;
    branchFilter?: string;
    items: Array<{ serviceName: string; msg: number; spend: number; purchases: number }>;
  }>;
}): Promise<{ sent: number; failed: number }> {
  if (params.results.length === 0) return { sent: 0, failed: 0 };

  const hnList = params.results.filter(
    (r) => resolveBranchBucket(r.branchFilter, `${r.profileName || ""} ${r.sheetTabName}`) === "HN"
  );
  const hcmList = params.results.filter(
    (r) => resolveBranchBucket(r.branchFilter, `${r.profileName || ""} ${r.sheetTabName}`) === "HCM"
  );
  const otherList = params.results.filter(
    (r) => resolveBranchBucket(r.branchFilter, `${r.profileName || ""} ${r.sheetTabName}`) === "OTHER"
  );

  let totalSent = 0;
  let totalFailed = 0;

  const groups: Array<{ label: string; list: typeof params.results }> = [];
  if (hnList.length > 0) groups.push({ label: "Hà Nội", list: hnList });
  if (hcmList.length > 0) groups.push({ label: "TP.HCM", list: hcmList });
  if (groups.length === 0 && otherList.length > 0) {
    groups.push({ label: "Toàn hệ thống", list: otherList });
  } else if (otherList.length > 0) {
    groups.push({ label: "Khác", list: otherList });
  }

  for (const grp of groups) {
    const built = buildBranchReportData(grp.list);
    if (built.totalByService.length === 0) continue;

    const res = await sendExecutiveReportImageToTelegram({
      timeSlot: params.timeSlot,
      title: `BÁO CÁO KÊNH FACEBOOK — CƠ SỞ ${grp.label.toUpperCase()}`,
      subtitle: `Ngày ${params.dateStr} • Khung giờ ${params.timeSlot === "17h" ? "17h (17:00)" : "24h (00:05 hôm sau)"}`,
      branchLabel: grp.label,
      totalByService: built.totalByService,
      grandTotal: built.grandTotal,
      staffBlocks: built.staffBlocks,
    });
    totalSent += res.sent;
    totalFailed += res.failed;
  }

  return { sent: totalSent, failed: totalFailed };
}

/**
 * Gửi cảnh báo Mỏi bài (Creative Fatigue) & Lỗi TKQC sang Telegram
 */
export async function sendHealthAlertToTelegram(params: {
  unhealthyAccounts: Array<{ name: string; fbAccountId: string; statusLabel: string }>;
  fatiguedCampaigns: Array<{ name: string; adAccountName: string; frequency: number; ctr: number; spend: number }>;
  ownerId?: string;
}): Promise<{ sent: number; failed: number }> {
  if (params.unhealthyAccounts.length === 0 && params.fatiguedCampaigns.length === 0) {
    return { sent: 0, failed: 0 };
  }
  const targets = await getActiveTelegramTargets("health", params.ownerId);
  if (targets.length === 0) return { sent: 0, failed: 0 };

  const lines: string[] = [`🩺 <b>[AutoAds] CẢNH BÁO SỨC KHỎE TKQC &amp; MỎI BÀI</b>`, ""];

  if (params.unhealthyAccounts.length > 0) {
    lines.push(`💳 <b>Tài khoản quảng cáo gặp sự cố (${params.unhealthyAccounts.length}):</b>`);
    for (const acc of params.unhealthyAccounts.slice(0, 10)) {
      lines.push(`• <b>${escapeHtml(acc.name)}</b> (${escapeHtml(acc.fbAccountId)}): ${escapeHtml(acc.statusLabel)}`);
    }
    lines.push("");
  }

  if (params.fatiguedCampaigns.length > 0) {
    lines.push(`⚠️ <b>Chiến dịch có dấu hiệu mỏi bài — Tần suất cao (${params.fatiguedCampaigns.length}):</b>`);
    for (const c of params.fatiguedCampaigns.slice(0, 10)) {
      lines.push(
        `• <b>${escapeHtml(c.name)}</b> (${escapeHtml(c.adAccountName)}) — Tần suất: <b>${c.frequency.toFixed(2)}</b> | CTR: ${c.ctr.toFixed(2)}% | Tiêu: ${Math.round(c.spend).toLocaleString("vi-VN")}đ`
      );
    }
  }

  const text = lines.join("\n");
  let sent = 0;
  let failed = 0;
  for (const t of targets) {
    const res = await sendRawTelegramMessage(t.botToken, t.chatId, text);
    if (res.ok) sent++;
    else failed++;
  }
  return { sent, failed };
}

/**
 * Cảnh báo Telegram khi Facebook Access Token của các TKQC sắp hết hạn (<= 7 ngày) hoặc đã hết hạn.
 */
export async function sendTokenExpiryAlertToTelegram(params: {
  expiringAccounts: Array<{
    name: string;
    fbAccountId: string;
    daysLeft: number;
    expiresAtText: string;
  }>;
  ownerId?: string;
}): Promise<{ sent: number; failed: number }> {
  if (params.expiringAccounts.length === 0) return { sent: 0, failed: 0 };
  const targets = await getActiveTelegramTargets("health", params.ownerId);
  if (targets.length === 0) return { sent: 0, failed: 0 };

  const lines: string[] = [
    `🔑 <b>[AutoAds] CẢNH BÁO META TOKEN SẮP HẾT HẠN</b>`,
    `Có <b>${params.expiringAccounts.length} TKQC</b> có Access Token sắp/đã hết hạn (chu kỳ 60 ngày của Meta):`,
    "",
  ];

  for (const acc of params.expiringAccounts.slice(0, 10)) {
    const badge =
      acc.daysLeft <= 0
        ? "🔴 ĐÃ HẾT HẠN"
        : acc.daysLeft <= 3
        ? `🟠 Còn ${acc.daysLeft} ngày`
        : `🟡 Còn ${acc.daysLeft} ngày`;
    lines.push(
      `• <b>${escapeHtml(acc.name)}</b> (${escapeHtml(acc.fbAccountId)}) — ${badge} (${escapeHtml(acc.expiresAtText)})`
    );
  }
  if (params.expiringAccounts.length > 10) {
    lines.push(`...và ${params.expiringAccounts.length - 10} TKQC khác.`);
  }
  lines.push("");
  lines.push(`👉 Vào <b>Cài đặt (/settings)</b> bấm <b>Kết nối lại Facebook (OAuth 1-Click)</b> để gia hạn thêm 60 ngày.`);

  const text = lines.join("\n");
  let sent = 0;
  let failed = 0;
  for (const t of targets) {
    const res = await sendRawTelegramMessage(t.botToken, t.chatId, text);
    if (res.ok) sent++;
    else failed++;
  }
  return { sent, failed };
}
