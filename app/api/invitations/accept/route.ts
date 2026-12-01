import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  const { token } = await req.json();
  if (!token) return NextResponse.json({ error: "token required" }, { status: 400 });

  const invitation = await db.invitation.findUnique({ where: { token } });

  if (!invitation) return NextResponse.json({ error: "Invalid invitation" }, { status: 404 });
  if (invitation.accepted) return NextResponse.json({ error: "Already accepted" }, { status: 409 });
  if (new Date(invitation.expiresAt) < new Date()) {
    return NextResponse.json({ error: "Invitation expired" }, { status: 410 });
  }

  await db.invitation.update({ where: { token }, data: { accepted: true } });

  return NextResponse.json({ ok: true, email: invitation.email, role: invitation.role });
}
