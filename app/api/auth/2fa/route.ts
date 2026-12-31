import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/api-auth";
import { encryptToken, decryptToken } from "@/lib/crypto";
import { generateTotpSecret, generateTotpQrData, verifyTotpToken } from "@/lib/totp";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, twoFactorEnabled: true },
    });

    return NextResponse.json({
      enabled: Boolean(user?.twoFactorEnabled),
      email: user?.email || session.user.email || "",
    });
  } catch (error) {
    console.error("[2FA GET] Lỗi:", error);
    return NextResponse.json({ error: "Không thể kiểm tra trạng thái 2FA." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`2fa:${session.user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Thao tác quá nhanh. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "");

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, twoFactorEnabled: true, twoFactorSecret: true },
    });

    if (!user) {
      return NextResponse.json({ error: "Không tìm thấy tài khoản." }, { status: 404 });
    }

    // 1. Tạo mã bí mật & mã QR mới để người dùng quét bằng Google Authenticator
    if (action === "setup") {
      const secret = generateTotpSecret();
      const { qrDataUrl, otpauthUrl } = await generateTotpQrData(user.email, secret);
      return NextResponse.json({
        success: true,
        secret,
        qrDataUrl,
        otpauthUrl,
      });
    }

    // 2. Xác minh mã 6 số & kích hoạt 2FA
    if (action === "enable") {
      const secret = String(body.secret || "").trim();
      const code = String(body.code || "").trim();

      if (!secret || !code) {
        return NextResponse.json(
          { error: "Vui lòng nhập mã 6 số từ ứng dụng Google Authenticator." },
          { status: 400 }
        );
      }

      if (!verifyTotpToken(secret, code)) {
        return NextResponse.json(
          { error: "Mã xác thực 6 số không đúng hoặc đã hết hạn. Vui lòng thử lại." },
          { status: 400 }
        );
      }

      const encryptedSecret = encryptToken(secret);
      await db.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: true,
          twoFactorSecret: encryptedSecret,
        },
      });

      await db.systemLog.create({
        data: {
          ownerId: user.id,
          action: "Bật xác thực 2 lớp (2FA)",
          target: user.email,
          status: "SUCCESS",
          message: `Tài khoản ${user.email} đã kích hoạt thành công bảo mật 2 lớp Google Authenticator (TOTP).`,
        },
      });

      return NextResponse.json({ success: true, enabled: true });
    }

    // 3. Tắt 2FA (bắt buộc nhập mã 6 số hiện tại để chống tắt trái phép)
    if (action === "disable") {
      const code = String(body.code || "").trim();
      if (!user.twoFactorEnabled || !user.twoFactorSecret) {
        return NextResponse.json({ success: true, enabled: false });
      }

      const plainSecret = decryptToken(user.twoFactorSecret);
      if (!plainSecret || !verifyTotpToken(plainSecret, code)) {
        return NextResponse.json(
          { error: "Mã xác thực 6 số không đúng. Cần nhập đúng mã từ Google Authenticator để tắt 2FA." },
          { status: 400 }
        );
      }

      await db.user.update({
        where: { id: user.id },
        data: {
          twoFactorEnabled: false,
          twoFactorSecret: null,
        },
      });

      await db.systemLog.create({
        data: {
          ownerId: user.id,
          action: "Tắt xác thực 2 lớp (2FA)",
          target: user.email,
          status: "SUCCESS",
          message: `Tài khoản ${user.email} đã tắt bảo mật 2 lớp Google Authenticator.`,
        },
      });

      return NextResponse.json({ success: true, enabled: false });
    }

    return NextResponse.json({ error: "Hành động không hợp lệ." }, { status: 400 });
  } catch (error) {
    console.error("[2FA POST] Lỗi:", error);
    return NextResponse.json({ error: "Lỗi xử lý xác thực 2 lớp." }, { status: 500 });
  }
}
