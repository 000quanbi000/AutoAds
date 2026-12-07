import { Resend } from "resend";
import nodemailer from "nodemailer";
import { db } from "@/lib/db";

// Tắt gửi cảnh báo qua Gmail/Email (chuyển toàn bộ cảnh báo sang Telegram Bot).
// Muốn bật lại sau này chỉ cần đặt biến môi trường ENABLE_EMAIL_ALERTS="true".
export const EMAIL_ALERTS_DISABLED = process.env.ENABLE_EMAIL_ALERTS !== "true";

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

/**
 * Gửi email ưu tiên qua Gmail SMTP (gửi được tới mọi địa chỉ email không cần xác minh tên miền),
 * tự động fallback sang Resend nếu chưa cấu hình GMAIL_APP_PASSWORD.
 */
async function dispatchEmail(params: {
  recipients: string[];
  subject: string;
  html: string;
}): Promise<{ sent: boolean; to: string; via?: "gmail" | "resend"; reason?: string }> {
  const { recipients, subject, html } = params;
  const emailTo = recipients.join(", ");

  if (recipients.length === 0) {
    return { sent: false, to: "", reason: "Không có email người nhận nào." };
  }

  // ── ƯU TIÊN 1: GMAIL SMTP (Nodemailer + Google App Password) ──
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "").trim();
  const gmailUser = (
    process.env.GMAIL_USER ||
    process.env.ALLOWED_ADMIN_EMAIL ||
    "kyquan1506@gmail.com"
  ).trim();

  if (gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });

      await transporter.sendMail({
        from: `AutoAds Facebook <${gmailUser}>`,
        to: recipients.join(", "),
        subject,
        html,
      });

      return { sent: true, to: emailTo, via: "gmail" };
    } catch (error) {
      console.error("[Notifications] Lỗi gửi Gmail SMTP:", error);
      return {
        sent: false,
        to: emailTo,
        via: "gmail",
        reason: error instanceof Error ? error.message : "Lỗi gửi Gmail SMTP",
      };
    }
  }

  // ── ƯU TIÊN 2: RESEND FALLBACK ──
  const apiKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.ALERT_EMAIL_FROM || "AutoAds Facebook <onboarding@resend.dev>";

  if (!apiKey) {
    return {
      sent: false,
      to: emailTo,
      reason: "Chưa cấu hình GMAIL_APP_PASSWORD hoặc RESEND_API_KEY trên Vercel.",
    };
  }

  try {
    const resend = new Resend(apiKey);
    const result = await resend.emails.send({
      from: emailFrom,
      to: recipients,
      subject,
      html,
    });

    if (result.error) {
      return { sent: false, to: emailTo, via: "resend", reason: result.error.message };
    }
    return { sent: true, to: emailTo, via: "resend" };
  } catch (error) {
    return {
      sent: false,
      to: emailTo,
      via: "resend",
      reason: error instanceof Error ? error.message : "Lỗi gửi email qua Resend",
    };
  }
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
 * Gửi email cảnh báo khẩn cấp (DANGER)
 */
export async function notifyCriticalAlerts(alerts: AlertPayload[]) {
  if (EMAIL_ALERTS_DISABLED) {
    return { sent: false, reason: "Đã tắt gửi cảnh báo Gmail (chỉ gửi Telegram)." };
  }
  const dangerAlerts = alerts.filter((a) => a.type === "DANGER");
  if (dangerAlerts.length === 0) return { sent: false, reason: "no_danger_alerts" };

  const recipients = await getAlertRecipientEmails();
  const itemsHtml = dangerAlerts
    .map(
      (a) =>
        `<li style="margin-bottom:10px;"><strong>${a.title}</strong><br/><span style="color:#475569;">${a.message}</span></li>`
    )
    .join("");

  return dispatchEmail({
    recipients,
    subject: `🚨 [AutoAds] ${dangerAlerts.length} cảnh báo hiệu suất quảng cáo mới`,
    html: `
      <div style="font-family:sans-serif;max-width:640px;margin:0 auto;padding:20px;border:1px solid #fecaca;border-radius:12px;">
        <h2 style="color:#dc2626;margin-top:0;">🚨 Cảnh báo từ AutoAds Facebook</h2>
        <p style="color:#334155;font-size:14px;">Hệ thống vừa ghi nhận các sự kiện tự động cần chú ý:</p>
        <ul style="font-size:14px;line-height:1.5;color:#1e293b;">${itemsHtml}</ul>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
        <p style="font-size:12px;color:#64748b;">Thời gian: ${new Date().toLocaleString("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
        })}</p>
      </div>
    `,
  });
}

/**
 * Gửi email tổng hợp cảnh báo CPA cao / Chi tiêu cao chưa có lượt mua dạng bảng chi tiết.
 */
export async function sendCpaMonitorEmail(
  violations: CpaViolationItem[],
  thresholds: { highCpaVnd: number; noPurchaseSpendVnd: number },
  customRecipients?: string[]
): Promise<{ sent: boolean; to?: string; via?: "gmail" | "resend"; reason?: string }> {
  if (EMAIL_ALERTS_DISABLED) {
    return { sent: false, reason: "Đã tắt gửi cảnh báo Gmail (chỉ gửi Telegram)." };
  }
  if (violations.length === 0) return { sent: false, reason: "no_violations" };

  const recipients =
    customRecipients && customRecipients.length > 0
      ? Array.from(new Set(customRecipients.map((e) => e.trim().toLowerCase()).filter(Boolean)))
      : await getAlertRecipientEmails();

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

  return dispatchEmail({
    recipients,
    subject: `🚨 [AutoAds] Cảnh báo ${violations.length} chiến dịch CPA cao / Chi tiêu cao chưa có BĐTT (${nowStr})`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:760px;margin:0 auto;padding:24px;background:#ffffff;border:1px solid #fecaca;border-radius:14px;">
        <h2 style="color:#dc2626;margin:0 0 8px;">🚨 Cảnh báo hiệu suất quảng cáo — AutoAds Facebook</h2>
        <p style="color:#334155;font-size:13px;margin:0 0 16px;">
          Thời điểm quét: <strong>${nowStr}</strong> · Ngưỡng cảnh báo:
          <strong>CPA &gt; ${thresholds.highCpaVnd.toLocaleString("vi-VN")} đ/lượt BĐTT</strong> hoặc
          <strong>Chi tiêu &gt; ${thresholds.noPurchaseSpendVnd.toLocaleString("vi-VN")} đ &amp; 0 lượt BĐTT</strong>.
        </p>

        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#f8fafc;border-bottom:2px solid #e2e8f0;font-size:11px;color:#475569;text-transform:uppercase;">
              <th style="padding:10px 8px;text-align:left;">Chiến dịch / TK</th>
              <th style="padding:10px 8px;text-align:center;">Lý do</th>
              <th style="padding:10px 8px;text-align:right;">Chi tiêu hôm nay</th>
              <th style="padding:10px 8px;text-align:right;">Tin nhắn</th>
              <th style="padding:10px 8px;text-align:right;">BĐTT</th>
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
}
