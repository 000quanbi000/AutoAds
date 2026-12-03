import { Resend } from "resend";
import { db } from "@/lib/db";

export async function getAlertRecipientEmails(): Promise<string[]> {
  const emailSet = new Set<string>();

  // 1. Lấy các email mặc định từ biến môi trường (nếu có)
  const envEmails =
    process.env.ALERT_EMAIL_TO ||
    process.env.ALLOWED_ADMIN_EMAIL ||
    "kyquan1506@gmail.com";
  for (const raw of envEmails.split(",")) {
    const clean = raw.trim().toLowerCase();
    if (clean) emailSet.add(clean);
  }

  // 2. Gộp thêm toàn bộ email đang bật trong bảng alert_recipients
  try {
    const dbRecipients = await db.alertRecipient.findMany({
      where: { enabled: true },
      select: { email: true },
    });
    for (const r of dbRecipients) {
      const clean = r.email.trim().toLowerCase();
      if (clean) emailSet.add(clean);
    }
  } catch (err) {
    console.warn("[Notifications] Không thể đọc bảng alert_recipients, dùng email mặc định:", err);
  }

  return Array.from(emailSet);
}

export interface AlertPayload {
  type: string;
  title: string;
  message: string;
  campaignId?: string | null;
}

export interface CpaViolationItem {
  campaignId: string;
  campaignName: string;
  adAccountName: string;
  currency: string;
  spend: number;
  conversions: number;
  messagingConversations: number;
  cpa: number;
  reason: "HIGH_CPA" | "NO_PURCHASE_HIGH_SPEND";
  reasonLabel: string;
}

/**
 * Gửi email cảnh báo khẩn cấp (DANGER) qua Resend nếu đã cấu hình RESEND_API_KEY.
 */
export async function notifyCriticalAlerts(alerts: AlertPayload[]) {
  const dangerAlerts = alerts.filter((a) => a.type === "DANGER");
  if (dangerAlerts.length === 0) return { sent: false, reason: "no_danger_alerts" };

  const apiKey = process.env.RESEND_API_KEY;
  const recipients = await getAlertRecipientEmails();
  const emailTo = recipients.join(", ");
  const emailFrom = process.env.ALERT_EMAIL_FROM || "AutoAds Facebook <onboarding@resend.dev>";

  if (!apiKey || recipients.length === 0) {
    return { sent: false, reason: "missing_resend_api_key" };
  }

  try {
    const resend = new Resend(apiKey);
    const itemsHtml = dangerAlerts
      .map(
        (a) =>
          `<li style="margin-bottom:10px;"><strong>${a.title}</strong><br/><span style="color:#475569;">${a.message}</span></li>`
      )
      .join("");

    const result = await resend.emails.send({
      from: emailFrom,
      to: recipients,
      subject: `🚨 [AutoAds] ${dangerAlerts.length} cảnh báo khẩn cấp mới`,
      html: `
        <div style="font-family:sans-serif;max-width:640px;margin:0 auto;padding:20px;border:1px solid #fecaca;border-radius:12px;">
          <h2 style="color:#dc2626;margin-top:0;">🚨 Cảnh báo khẩn cấp từ AutoAds Facebook</h2>
          <p style="color:#334155;font-size:14px;">Hệ thống vừa ghi nhận các sự kiện tự động cần chú ý:</p>
          <ul style="font-size:14px;line-height:1.5;color:#1e293b;">${itemsHtml}</ul>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
          <p style="font-size:12px;color:#64748b;">Thời gian: ${new Date().toLocaleString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}</p>
        </div>
      `,
    });

    if (result.error) {
      console.error("[Notifications] Resend error:", result.error);
      return { sent: false, reason: result.error.message };
    }
    return { sent: true, to: emailTo };
  } catch (error) {
    console.error("[Notifications] Không thể gửi email cảnh báo:", error);
    return {
      sent: false,
      reason: error instanceof Error ? error.message : "send_failed",
    };
  }
}

/**
 * Gửi email tổng hợp cảnh báo CPA cao / Chi tiêu lớn không có lượt mua dạng bảng chi tiết về Gmail.
 */
export async function sendCpaMonitorEmail(
  violations: CpaViolationItem[],
  thresholds: { highCpaVnd: number; noPurchaseSpendVnd: number }
): Promise<{ sent: boolean; to?: string; reason?: string }> {
  if (violations.length === 0) return { sent: false, reason: "no_violations" };

  const apiKey = process.env.RESEND_API_KEY;
  const recipients = await getAlertRecipientEmails();
  const emailTo = recipients.join(", ");
  const emailFrom = process.env.ALERT_EMAIL_FROM || "AutoAds Facebook <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      sent: false,
      to: emailTo,
      reason: "Chưa cấu hình RESEND_API_KEY trên Vercel Environment Variables.",
    };
  }

  const rowsHtml = violations
    .map((v) => {
      const badgeColor = v.reason === "HIGH_CPA" ? "#d97706" : "#dc2626";
      const badgeBg = v.reason === "HIGH_CPA" ? "#fef3c7" : "#fee2e2";
      const unit = v.currency === "USD" ? " USD" : " đ";
      return `
        <tr style="border-bottom:1px solid #e2e8f0;">
          <td style="padding:10px 8px;font-size:13px;">
            <strong style="color:#0f172a;">${v.campaignName}</strong><br/>
            <span style="color:#64748b;font-size:11px;">${v.adAccountName}</span>
          </td>
          <td style="padding:10px 8px;text-align:center;">
            <span style="display:inline-block;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${badgeBg};color:${badgeColor};">
              ${v.reasonLabel}
            </span>
          </td>
          <td style="padding:10px 8px;text-align:right;font-weight:700;color:#0f172a;font-size:13px;">
            ${Math.round(v.spend).toLocaleString("vi-VN")}${unit}
          </td>
          <td style="padding:10px 8px;text-align:right;font-size:13px;color:#4f46e5;font-weight:600;">
            ${v.messagingConversations}
          </td>
          <td style="padding:10px 8px;text-align:right;font-size:13px;color:#059669;font-weight:700;">
            ${v.conversions}
          </td>
          <td style="padding:10px 8px;text-align:right;font-weight:700;color:#dc2626;font-size:13px;">
            ${v.cpa > 0 ? `${Math.round(v.cpa).toLocaleString("vi-VN")}${unit}` : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  const nowStr = new Date().toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  try {
    const resend = new Resend(apiKey);
    const result = await resend.emails.send({
      from: emailFrom,
      to: recipients,
      subject: `🚨 [AutoAds] Phát hiện ${violations.length} chiến dịch CPA cao / đốt tiền không ra đơn (${nowStr})`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:760px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #fecaca;border-radius:14px;">
          <h2 style="color:#dc2626;margin:0 0 8px;">🚨 Cảnh báo tự động từ AutoAds Facebook</h2>
          <p style="color:#334155;font-size:13px;margin:0 0 16px;">
            Quét lúc <strong>${nowStr}</strong> · Ngưỡng cảnh báo:
            <strong>CPA &gt; ${thresholds.highCpaVnd.toLocaleString("vi-VN")} đ/lượt mua</strong> hoặc
            <strong>Chi tiêu &gt; ${thresholds.noPurchaseSpendVnd.toLocaleString("vi-VN")} đ &amp; 0 lượt mua</strong>.
          </p>

          <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
            <thead>
              <tr style="background:#f8fafc;border-bottom:2px solid #e2e8f0;font-size:11px;color:#475569;text-transform:uppercase;">
                <th style="padding:10px 8px;text-align:left;">Chiến dịch / TK</th>
                <th style="padding:10px 8px;text-align:center;">Lý do</th>
                <th style="padding:10px 8px;text-align:right;">Chi tiêu hôm nay</th>
                <th style="padding:10px 8px;text-align:right;">Tin nhắn</th>
                <th style="padding:10px 8px;text-align:right;">Lượt mua</th>
                <th style="padding:10px 8px;text-align:right;">CPA</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>

          <div style="margin-top:20px;text-align:center;">
            <a href="${process.env.NEXTAUTH_URL || "https://auto-ads-xlfd.vercel.app"}/reports"
               style="display:inline-block;padding:10px 20px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:700;">
              Mở Báo cáo AutoAds để kiểm tra ngay →
            </a>
          </div>

          <p style="margin-top:16px;font-size:11px;color:#94a3b8;text-align:center;">
            Hệ thống đang ở chế độ Chỉ đọc an toàn — chưa tự động tắt chiến dịch.
          </p>
        </div>
      `,
    });

    if (result.error) {
      return { sent: false, to: emailTo, reason: result.error.message };
    }
    return { sent: true, to: emailTo };
  } catch (error) {
    return {
      sent: false,
      to: emailTo,
      reason: error instanceof Error ? error.message : "Lỗi gửi email qua Resend",
    };
  }
}
