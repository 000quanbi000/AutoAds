import { db } from "@/lib/db";
import { decryptToken } from "@/lib/crypto";
import type { CpaViolationItem } from "@/lib/notifications";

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
 * Gửi tóm tắt báo cáo khung giờ (17h / 24h) sang Telegram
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
  const targets = await getActiveTelegramTargets("hourly");
  if (targets.length === 0) return { sent: 0, failed: 0 };

  const lines: string[] = [
    `📊 <b>[AutoAds] BÁO CÁO KHUNG GIỜ ${params.timeSlot.toUpperCase()} — ${escapeHtml(params.dateStr)}</b>`,
    "",
  ];

  let grandSpend = 0;
  let grandMsg = 0;
  let grandBuy = 0;

  for (const r of params.results) {
    const spend = r.items.reduce((s, i) => s + i.spend, 0);
    const msg = r.items.reduce((s, i) => s + i.msg, 0);
    const buy = r.items.reduce((s, i) => s + i.purchases, 0);
    grandSpend += spend;
    grandMsg += msg;
    grandBuy += buy;

    const br = r.branchFilter && r.branchFilter !== "ALL" ? ` [${r.branchFilter}]` : "";
    lines.push(`👤 <b>${escapeHtml(r.profileName || r.sheetTabName)}${br}</b>: <b>${Math.round(spend).toLocaleString("vi-VN")}đ</b> | ${msg} MSG | ${buy} BĐTT`);
    for (const it of r.items) {
      if (it.spend === 0 && it.msg === 0 && it.purchases === 0) continue;
      const cpBuy = it.purchases > 0 ? ` (${Math.round(it.spend / it.purchases).toLocaleString("vi-VN")}đ/BĐTT)` : "";
      lines.push(
        `   • ${escapeHtml(it.serviceName)}: ${Math.round(it.spend).toLocaleString("vi-VN")}đ · ${it.msg} MSG · ${it.purchases} BĐTT${cpBuy}`
      );
    }
  }

  lines.push(
    "",
    `💰 <b>TỔNG TOÀN TEAM:</b> <b>${Math.round(grandSpend).toLocaleString("vi-VN")}đ</b> | ${grandMsg} MSG | <b>${grandBuy} BĐTT</b>`
  );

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
