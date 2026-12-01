import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { type AdAccountStatus } from "@prisma/client";
import { requireAuth, requireEditor, getOwnerWhere } from "@/lib/api-auth";
import { encryptToken } from "@/lib/crypto";

function sanitizeAccount<T extends { accessToken?: string | null }>(acc: T) {
  const { accessToken, ...rest } = acc;
  return {
    ...rest,
    hasToken: Boolean(accessToken),
  };
}

export async function GET() {
  try {
    const { session, errorResponse } = await requireAuth();
    if (errorResponse || !session) return errorResponse!;

    const accounts = await db.adAccount.findMany({
      where: getOwnerWhere(session),
      include: {
        owner: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json(accounts.map(sanitizeAccount));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { session, errorResponse } = await requireEditor();
    if (errorResponse || !session) return errorResponse!;

    const body = await request.json();
    const { name, fbAccountId, balance, currency, status, accessToken } = body;

    if (!name || !String(name).trim()) {
      return NextResponse.json(
        { success: false, error: "Tên tài khoản BM không được để trống" },
        { status: 400 }
      );
    }

    const parsedBalance =
      balance !== undefined && balance !== "" ? parseFloat(String(balance)) : 50000000;

    const account = await db.adAccount.create({
      data: {
        ownerId: session.user.id,
        name: String(name).trim(),
        fbAccountId: fbAccountId ? String(fbAccountId).trim() : null,
        status: (status as AdAccountStatus) || "ACTIVE",
        balance: Number.isNaN(parsedBalance) ? 0 : parsedBalance,
        currency: currency ? String(currency).toUpperCase() : "VND",
        accessToken: accessToken ? encryptToken(String(accessToken)) : null,
      },
    });
    return NextResponse.json(sanitizeAccount(account));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
