import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, getOwnerWhere } from "@/lib/api-auth";

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const take = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 20, 1), 100) : 50;

    const logs = await db.systemLog.findMany({
      where: getOwnerWhere(session),
      orderBy: { time: "desc" },
      take,
    });

    return NextResponse.json(logs);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("GET logs error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
