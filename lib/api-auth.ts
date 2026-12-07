import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { canEdit } from "@/lib/permissions";
import { safeEqual } from "@/lib/crypto";

export async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { success: false, error: "Chưa đăng nhập (Unauthorized)" },
        { status: 401 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export async function requireEditor() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) {
    return { session: null, errorResponse };
  }
  if (!canEdit(session.user.role)) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { success: false, error: "Bạn không có quyền chỉnh sửa (Forbidden)" },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export async function requireAdmin() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) {
    return { session: null, errorResponse };
  }
  if (session.user.role !== "ADMIN") {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { success: false, error: "Chỉ quản trị viên (ADMIN) mới được thực hiện thao tác này" },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}

export function isAdminRole(role?: string | null): boolean {
  return role === "ADMIN";
}

export function getOwnerWhere(session: { user: { id: string; role: string } }) {
  return isAdminRole(session.user.role) ? {} : { ownerId: session.user.id };
}

export function getCampaignOwnerWhere(session: { user: { id: string; role: string } }) {
  return isAdminRole(session.user.role)
    ? {}
    : { adAccount: { ownerId: session.user.id } };
}

/**
 * Xác thực CRON_SECRET bằng timingSafeEqual (chống Timing Attack).
 */
export function verifyCronSecret(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;

  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const provided = authHeader.slice(7).trim();
    if (safeEqual(provided, cronSecret)) return true;
  }

  try {
    const { searchParams } = new URL(request.url);
    const querySecret = searchParams.get("secret") || "";
    if (querySecret && safeEqual(querySecret, cronSecret)) return true;
  } catch {
    // ignore invalid URL
  }

  return false;
}

export async function requireCronOrEditor(request: Request) {
  if (verifyCronSecret(request)) {
    return { isCron: true, session: null, errorResponse: null };
  }

  const { session, errorResponse } = await requireEditor();
  if (errorResponse) {
    return { isCron: false, session: null, errorResponse };
  }
  return { isCron: false, session, errorResponse: null };
}
