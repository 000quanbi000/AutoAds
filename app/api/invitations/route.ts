import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { createAuditLog } from "@/lib/audit";

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { email, role } = await req.json();
  if (!email || !role) {
    return NextResponse.json({ error: "email and role required" }, { status: 400 });
  }

  // Check if user already exists
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json({ error: "User with this email already exists" }, { status: 409 });
  }

  // Create invitation
  const token = crypto.randomUUID();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7); // 7 days

  const invitation = await db.invitation.create({
    data: { email, role, token, expiresAt },
  });

  // Try to send email via Resend if configured
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && resendKey !== "your-resend-key") {
    try {
      const { Resend } = await import("resend");
      const resend = new Resend(resendKey);
      const appUrl = process.env.NEXTAUTH_URL ?? "http://localhost:3000";

      await resend.emails.send({
        from: "Marketing Admin <noreply@yourdomain.com>",
        to: email,
        subject: "Lời mời tham gia Marketing Admin",
        html: `
          <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #1e293b; margin-bottom: 8px;">Lời mời tham gia</h2>
            <p style="color: #64748b;">Bạn được mời tham gia <strong>Marketing Admin</strong> với vai trò <strong>${role}</strong>.</p>
            <a href="${appUrl}/invite/accept?token=${token}" 
               style="display: inline-block; margin-top: 16px; padding: 12px 24px; background: #2563eb; color: white; border-radius: 8px; text-decoration: none; font-weight: 600;">
              Chấp nhận lời mời
            </a>
            <p style="color: #94a3b8; font-size: 12px; margin-top: 16px;">Link hết hạn sau 7 ngày. Nếu bạn không mong đợi lời mời này, hãy bỏ qua email này.</p>
          </div>
        `,
      });
    } catch (err) {
      console.error("[Invite] Email send failed:", err);
      // Continue even if email fails
    }
  }

  await createAuditLog({
    userId: session.user.id!,
    action: "INVITE_USER",
    resource: "Invitation",
    resourceId: invitation.id,
    metadata: { email, role },
  });

  return NextResponse.json({
    invitation: { id: invitation.id, email, role, token, expiresAt: invitation.expiresAt.toISOString() },
    emailSent: !!(resendKey && resendKey !== "your-resend-key"),
  }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const invitations = await db.invitation.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    invitations: invitations.map((inv) => ({
      ...inv,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
    })),
  });
}
