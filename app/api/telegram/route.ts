import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireEditor } from "@/lib/api-auth";
import { encryptToken, decryptToken, redactSecrets } from "@/lib/crypto";
import { sendRawTelegramMessage } from "@/lib/telegram";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";

export async function GET() {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const cfg = await db.telegramConfig.findUnique({
      where: { ownerId: session.user.id },
    });

    return NextResponse.json({
      configured: Boolean(cfg),
      enabled: cfg ? cfg.enabled : true,
      hasToken: Boolean(cfg?.botToken),
      chatId: cfg?.chatId || "",
      notifyCpa: cfg ? cfg.notifyCpa : true,
      notifyHourly: cfg ? cfg.notifyHourly : true,
      notifyHealth: cfg ? cfg.notifyHealth : true,
      hasEnvFallback: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID),
    });
  } catch (error) {
    console.error("[Telegram GET] Lỗi:", redactSecrets(error));
    return NextResponse.json({ error: "Không thể tải cấu hình Telegram." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`telegram:${session.user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "save");

    if (action === "test") {
      const existing = await db.telegramConfig.findUnique({
        where: { ownerId: session.user.id },
      });
      const rawToken =
        String(body.botToken || "").trim() ||
        (existing?.botToken ? decryptToken(existing.botToken) : "") ||
        process.env.TELEGRAM_BOT_TOKEN ||
        "";
      const chatId =
        String(body.chatId || "").trim() ||
        existing?.chatId ||
        process.env.TELEGRAM_CHAT_ID ||
        "";

      if (!rawToken || !chatId) {
        return NextResponse.json(
          { ok: false, error: "Vui lòng nhập Telegram Bot Token và Chat ID trước khi gửi thử." },
          { status: 400 }
        );
      }

      const nowStr = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
      const res = await sendRawTelegramMessage(
        rawToken,
        chatId,
        `✅ <b>[AutoAds] Kết nối Telegram Bot thành công!</b>\n🕒 <i>${nowStr}</i>\nTừ giờ hệ thống sẽ gửi cảnh báo CPA, tóm tắt khung giờ 17h/24h và cảnh báo mỏi bài / lỗi TKQC về kênh này.`
      );

      if (!res.ok) {
        return NextResponse.json(
          { ok: false, error: `Gửi Telegram thất bại: ${res.error}` },
          { status: 400 }
        );
      }

      return NextResponse.json({ ok: true, message: "Đã gửi tin nhắn thử nghiệm tới Telegram thành công!" });
    }

    // Lưu cấu hình Telegram
    const existing = await db.telegramConfig.findUnique({
      where: { ownerId: session.user.id },
    });

    const inputToken = String(body.botToken || "").trim();
    const chatId = String(body.chatId || "").trim();
    const enabled = body.enabled !== false;
    const notifyCpa = body.notifyCpa !== false;
    const notifyHourly = body.notifyHourly !== false;
    const notifyHealth = body.notifyHealth !== false;

    if (!chatId) {
      return NextResponse.json({ error: "Vui lòng nhập Telegram Chat ID." }, { status: 400 });
    }

    const encryptedToken = inputToken
      ? encryptToken(inputToken)
      : existing?.botToken || "";

    if (!encryptedToken) {
      return NextResponse.json({ error: "Vui lòng nhập Telegram Bot Token." }, { status: 400 });
    }

    await db.telegramConfig.upsert({
      where: { ownerId: session.user.id },
      create: {
        ownerId: session.user.id,
        enabled,
        botToken: encryptedToken,
        chatId,
        notifyCpa,
        notifyHourly,
        notifyHealth,
      },
      update: {
        enabled,
        botToken: encryptedToken,
        chatId,
        notifyCpa,
        notifyHourly,
        notifyHealth,
      },
    });

    return NextResponse.json({ ok: true, message: "Đã lưu cấu hình Telegram Bot (mã hóa AES-256-GCM)!" });
  } catch (error) {
    console.error("[Telegram POST] Lỗi:", error);
    return NextResponse.json({ error: "Không thể lưu cấu hình Telegram." }, { status: 500 });
  }
}
