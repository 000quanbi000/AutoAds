import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const take = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 20, 1), 100) : 50;

    const logs = await db.systemLog.findMany({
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
