import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, requireEditor } from "@/lib/api-auth";

export async function GET() {
  try {
    const { errorResponse } = await requireAuth();
    if (errorResponse) return errorResponse;

    const schedules = await db.systemSchedule.findMany({
      orderBy: { time: "asc" },
    });
    return NextResponse.json(schedules);
  } catch (error: any) {
    console.error("GET schedules error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { name, description, time, action } = body;
    const newSchedule = await db.systemSchedule.create({
      data: {
        name,
        description,
        time,
        action: action || "CUSTOM_ACTION",
        enabled: true,
      },
    });
    return NextResponse.json(newSchedule);
  } catch (error: any) {
    console.error("POST schedule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const body = await request.json();
    const { id, enabled, name, description, time, action } = body;

    const data: any = {};
    if (enabled !== undefined) data.enabled = !!enabled;
    if (name !== undefined) data.name = name;
    if (description !== undefined) data.description = description;
    if (time !== undefined) data.time = time;
    if (action !== undefined) data.action = action;

    const updated = await db.systemSchedule.update({
      where: { id },
      data,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PUT schedule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { errorResponse } = await requireEditor();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "Missing id" }, { status: 400 });
    }
    await db.systemSchedule.delete({
      where: { id },
    });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("DELETE schedule error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
