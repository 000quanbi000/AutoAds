import { NextResponse } from "next/server";
import { requireCronOrEditor, isAdminRole } from "@/lib/api-auth";
import { runCpaAndSpendMonitor } from "@/lib/cpa-monitor";

export const maxDuration = 60;

async function handleMonitor(request: Request) {
  try {
    // Cho phép xác thực qua Header Authorization: Bearer <CRON_SECRET>, query ?secret=<CRON_SECRET>, hoặc session ADMIN/USER
    const { searchParams } = new URL(request.url);
    const querySecret = searchParams.get("secret");
    const envCronSecret = process.env.CRON_SECRET;

    let isAuthorizedCron = Boolean(envCronSecret && querySecret && querySecret === envCronSecret);
    let sessionUserId: string | undefined;
    let sessionRole: string | undefined;

    if (!isAuthorizedCron) {
      const authCheck = await requireCronOrEditor(request);
      if (authCheck.errorResponse) return authCheck.errorResponse;
      isAuthorizedCron = authCheck.isCron;
      sessionUserId = authCheck.session?.user?.id;
      sessionRole = authCheck.session?.user?.role;
    }

    let body: Record<string, unknown> = {};
    if (request.method === "POST") {
      body = await request.json().catch(() => ({}));
    }

    const syncParam = searchParams.get("sync");
    const forceParam = searchParams.get("force");

    const syncFromFacebook =
      body.syncFromFacebook !== undefined
        ? Boolean(body.syncFromFacebook)
        : syncParam !== "false";
    const forceNotify =
      body.forceNotify !== undefined ? Boolean(body.forceNotify) : forceParam === "true";

    const highCpaVnd = body.highCpaVnd ? Number(body.highCpaVnd) : undefined;
    const noPurchaseSpendVnd = body.noPurchaseSpendVnd
      ? Number(body.noPurchaseSpendVnd)
      : undefined;

    const ownerId =
      !isAuthorizedCron && sessionUserId && !isAdminRole(sessionRole)
        ? sessionUserId
        : undefined;

    const result = await runCpaAndSpendMonitor({
      syncFromFacebook,
      forceNotify,
      ownerId,
      highCpaVnd,
      noPurchaseSpendVnd,
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("[CPA Monitor API] Error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleMonitor(request);
}

export async function POST(request: Request) {
  return handleMonitor(request);
}
