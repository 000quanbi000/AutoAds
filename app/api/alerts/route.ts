import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor, getOwnerWhere } from "@/lib/api-auth";

export async function GET(request: Request) {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const { searchParams } = new URL(request.url);
    const limitParam = searchParams.get("limit");
    const take = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 20, 1), 100) : 50;

    const alerts = await db.systemAlert.findMany({
      where: getOwnerWhere(session),
      orderBy: { createdAt: "desc" },
      take,
    });

    return NextResponse.json(alerts);
  } catch (error: any) {
    console.error("GET alerts error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const all = searchParams.get("all");

    if (all === "true") {
      await db.systemAlert.deleteMany({});
      return NextResponse.json({ success: true });
    }

    if (!id) {
      return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
    }

    await db.systemAlert.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE alert error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
