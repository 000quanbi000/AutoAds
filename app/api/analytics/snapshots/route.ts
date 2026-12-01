import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { getSnapshotAnalytics, type TimeRange } from "@/lib/snapshots";

export async function GET(request: Request) {
  try {
    const { errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const rawRange = searchParams.get("range");
    const range: TimeRange =
      rawRange === "7d" || rawRange === "30d" ? rawRange : "24h";

    const data = await getSnapshotAnalytics(range);
    return NextResponse.json(data);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
