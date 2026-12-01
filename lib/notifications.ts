import { Resend } from "resend";

export interface AlertPayload {
  type: string;
  title: string;
  message: string;
  campaignId?: string | null;
}

/**
 * Gửi email cảnh báo khẩn cấp (DANGER) qua Resend nếu đã cấu hình RESEND_API_KEY và ALERT_EMAIL_TO.
 * Không làm gián đoạn luồng chính nếu chưa cấu hình hoặc gửi lỗi.
 */
export async function notifyCriticalAlerts(alerts: AlertPayload[]) {
  const dangerAlerts = alerts.filter((a) => a.type === "DANGER");
  if (dangerAlerts.length === 0) return;

  const apiKey = process.env.RESEND_API_KEY;
  const emailTo = process.env.ALERT_EMAIL_TO || process.env.SUPERADMIN_EMAIL;
  const emailFrom = process.env.ALERT_EMAIL_FROM || "AutoAds Facebook <onboarding@resend.dev>";

  if (!apiKey || !emailTo) return;

  try {
    const resend = new Resend(apiKey);
    const itemsHtml = dangerAlerts
      .map(
        (a) =>
          `<li style="margin-bottom:10px;"><strong>${a.title}</strong><br/><span style="color:#475569;">${a.message}</span></li>`
      )
      .join("");

    await resend.emails.send({
      from: emailFrom,
      to: emailTo.split(",").map((e) => e.trim()),
      subject: `🚨 [AutoAds] ${dangerAlerts.length} cảnh báo khẩn cấp mới`,
      html: `
        <div style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:20px;border:1px solid #fecaca;border-radius:12px;">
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
  } catch (error) {
    console.error("[Notifications] Không thể gửi email cảnh báo:", error);
  }
}
