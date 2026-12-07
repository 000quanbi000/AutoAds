import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { createHash, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { decryptToken } from "@/lib/crypto";
import { verifyTotpToken } from "@/lib/totp";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      role: Role;
    };
  }
}

export const OWNER_ADMIN_EMAIL = (process.env.ALLOWED_ADMIN_EMAIL || "kyquan1506@gmail.com")
  .trim()
  .toLowerCase();

const OWNER_PASSWORD_HASH =
  process.env.ADMIN_PASSWORD_HASH ||
  "ce9962cb959b811914c0e799b2086db232c812a67de5fdc757f322c5a79f21b8";

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export function verifyOwnerPassword(rawPassword: string): boolean {
  const inputHash = createHash("sha256")
    .update(`autoads-v1:${rawPassword.trim()}`)
    .digest("hex");

  const a = Buffer.from(inputHash, "hex");
  const b = Buffer.from(OWNER_PASSWORD_HASH, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function recordFailedLogin(email: string): Promise<{
  locked: boolean;
  attemptsLeft: number;
}> {
  try {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, failedLoginCount: true },
    });
    if (!user) return { locked: false, attemptsLeft: MAX_FAILED_LOGINS };

    const nextCount = (user.failedLoginCount || 0) + 1;
    const shouldLock = nextCount >= MAX_FAILED_LOGINS;
    const lockedUntil = shouldLock
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000)
      : null;

    await db.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: nextCount,
        lockedUntil,
      },
    });

    if (shouldLock) {
      await db.systemLog.create({
        data: {
          ownerId: user.id,
          action: "Cảnh báo bảo mật đăng nhập",
          target: email,
          status: "FAILED",
          message: `Tài khoản ${email} đã bị tạm khóa ${LOCKOUT_MINUTES} phút do nhập sai mật khẩu ${nextCount} lần liên tiếp.`,
        },
      });
    }

    return {
      locked: shouldLock,
      attemptsLeft: Math.max(0, MAX_FAILED_LOGINS - nextCount),
    };
  } catch {
    return { locked: false, attemptsLeft: MAX_FAILED_LOGINS };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  providers: [
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        totp: { label: "2FA Code", type: "text" },
      },
      async authorize(credentials) {
        const inputEmail = String(credentials?.email || "").trim().toLowerCase();
        const inputPassword = String(credentials?.password || "");
        const inputTotp = String(credentials?.totp || "").trim();

        if (!inputEmail || !inputPassword) return null;

        const dbUser = await db.user.findUnique({
          where: { email: inputEmail },
          select: {
            id: true,
            name: true,
            email: true,
            image: true,
            role: true,
            active: true,
            passwordHash: true,
            failedLoginCount: true,
            lockedUntil: true,
            twoFactorEnabled: true,
            twoFactorSecret: true,
          },
        });

        // Kiểm tra khóa tạm thời chống Brute-Force
        if (dbUser?.lockedUntil && dbUser.lockedUntil.getTime() > Date.now()) {
          return null;
        }

        const isOwner = inputEmail === OWNER_ADMIN_EMAIL;
        let passwordValid = false;

        if (isOwner) {
          passwordValid = verifyOwnerPassword(inputPassword);
        } else if (dbUser && dbUser.active && dbUser.passwordHash) {
          passwordValid = verifyPassword(inputPassword, dbUser.passwordHash);
        }

        if (!passwordValid) {
          await recordFailedLogin(inputEmail);
          return null;
        }

        // Nếu tài khoản đã bật 2FA (Google Authenticator), bắt buộc xác minh mã 6 số
        if (dbUser?.twoFactorEnabled && dbUser?.twoFactorSecret) {
          const plainSecret = decryptToken(dbUser.twoFactorSecret);
          if (!plainSecret || !verifyTotpToken(plainSecret, inputTotp)) {
            return null;
          }
        }

        // Đăng nhập thành công -> reset bộ đếm sai mật khẩu
        if (dbUser && (dbUser.failedLoginCount > 0 || dbUser.lockedUntil)) {
          await db.user
            .update({
              where: { id: dbUser.id },
              data: { failedLoginCount: 0, lockedUntil: null },
            })
            .catch(() => {});
        }

        if (isOwner) {
          return {
            id: dbUser?.id || "owner-admin-id",
            email: OWNER_ADMIN_EMAIL,
            name: dbUser?.name || "Quân Admin",
          };
        }

        return {
          id: dbUser!.id,
          email: dbUser!.email,
          name: dbUser!.name || dbUser!.email,
          image: dbUser!.image,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.email) {
        const isOwner = user.email.toLowerCase() === OWNER_ADMIN_EMAIL;
        try {
          const dbUser = await db.user.upsert({
            where: { email: user.email.toLowerCase() },
            update: {
              ...(isOwner ? { role: "ADMIN", active: true } : {}),
            },
            create: {
              email: user.email.toLowerCase(),
              name: user.name || user.email,
              role: isOwner ? "ADMIN" : "USER",
              active: true,
            },
            select: { id: true, role: true },
          });

          token.sub = dbUser.id;
          token["role"] = dbUser.role;
        } catch (err) {
          console.error("[Auth] DB upsert warning:", err);
          token.sub = user.id || "owner-admin-id";
          token["role"] = isOwner ? "ADMIN" : "USER";
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = (token["role"] as Role) ?? "USER";
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
