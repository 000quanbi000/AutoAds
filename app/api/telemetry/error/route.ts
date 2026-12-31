import { NextResponse } from "next/server";
import { checkRateLimitAsync, getClientIp } from "@/lib/rate-limit";
import { captureException } from "@/lib/sentry";

/**
 * Tiếp nhận lỗi React phía trình duyệt (từ app/global-error.tsx) để đẩy về Sentry an toàn
 * mà không cần lộ SENTRY_DSN ra client bundle.
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimitAsync(`telemetry:${ip}`, 20, 5 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json({ ok: false }, { status: 429 });
    }

    const body = await request.json().catch(() => ({}));
    const message = String(body.message || "Client runtime error").slice(0, 500);
    const stack = body.stack ? String(body.stack).slice(0, 4000) : undefined;
    const digest = body.digest ? String(body.digest).slice(0, 100) : undefined;
    const url = body.url ? String(body.url).slice(0, 300) : undefined;

    const syntheticError = new Error(message);
    syntheticError.name = String(body.name || "ClientError").slice(0, 80);
    if (stack) syntheticError.stack = stack;

    const res = await captureException(syntheticError, {
      tags: { source: "client-global-error" },
      extra: { digest },
      request: { url, method: "CLIENT" },
    });

    return NextResponse.json({ ok: true, sent: res.sent });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
