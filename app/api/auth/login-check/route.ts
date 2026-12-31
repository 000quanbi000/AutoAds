import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";
import {
  OWNER_ADMIN_EMAIL,
  verifyOwnerPassword,
  recordFailedLogin,
  LOCKOUT_MINUTES,
} from "@/lib/auth";

/**
 * Bước tiền kiểm tra đăng nhập:
 * - Chống Brute-Force theo IP (15 lần / 5 phút) và khóa tài khoản sau 5 lần nhập sai mật khẩu (15 phút).
 * - Báo cho trang /login biết tài khoản có bật 2FA (Google Authenticator) hay không.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`login:${ip}`, 15, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error: `Quá nhiều yêu cầu đăng nhập từ thiết bị này. Vui lòng thử lại sau ${rl.retryAfterSeconds} giây.`,
        },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!email || !password) {
      return NextResponse.json(
        { ok: false, error: "Vui lòng nhập đầy đủ email và mật khẩu." },
        { status: 400 }
      );
    }

    const dbUser = await db.user.findUnique({
      where: { email },
      select: {
        id: true,
        active: true,
        passwordHash: true,
        lockedUntil: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
      },
    });

    if (dbUser?.lockedUntil && dbUser.lockedUntil.getTime() > Date.now()) {
      const remainMin = Math.max(
        1,
        Math.ceil((dbUser.lockedUntil.getTime() - Date.now()) / 60000)
      );
      return NextResponse.json(
        {
          ok: false,
          locked: true,
          error: `Tài khoản đang tạm khóa do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau ${remainMin} phút.`,
        },
        { status: 423 }
      );
    }

    const isOwner = email === OWNER_ADMIN_EMAIL;
    let passwordValid = false;
    if (isOwner) {
      passwordValid = verifyOwnerPassword(password);
    } else if (dbUser && dbUser.active && dbUser.passwordHash) {
      passwordValid = verifyPassword(password, dbUser.passwordHash);
    }

    if (!passwordValid) {
      const failInfo = await recordFailedLogin(email);
      const msg = failInfo.locked
        ? `Nhập sai mật khẩu quá 5 lần. Tài khoản đã bị tạm khóa ${LOCKOUT_MINUTES} phút để bảo vệ.`
        : "Email hoặc mật khẩu không đúng. Vui lòng thử lại.";
      return NextResponse.json({ ok: false, error: msg }, { status: 401 });
    }

    const requiresTwoFactor = Boolean(dbUser?.twoFactorEnabled && dbUser?.twoFactorSecret);
    return NextResponse.json({
      ok: true,
      requiresTwoFactor,
    });
  } catch (error) {
    console.error("[Login Check] Lỗi:", error);
    return NextResponse.json(
      { ok: false, error: "Không thể kiểm tra thông tin đăng nhập." },
      { status: 500 }
    );
  }
}
