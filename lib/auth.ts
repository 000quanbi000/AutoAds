import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { createHash, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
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

const OWNER_ADMIN_EMAIL = (process.env.ALLOWED_ADMIN_EMAIL || "kyquan1506@gmail.com")
  .trim()
  .toLowerCase();

const OWNER_PASSWORD_HASH =
  process.env.ADMIN_PASSWORD_HASH ||
  "ce9962cb959b811914c0e799b2086db232c812a67de5fdc757f322c5a79f21b8";

function verifyOwnerPassword(rawPassword: string): boolean {
  const inputHash = createHash("sha256")
    .update(`autoads-v1:${rawPassword.trim()}`)
    .digest("hex");

  const a = Buffer.from(inputHash, "hex");
  const b = Buffer.from(OWNER_PASSWORD_HASH, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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
      },
      async authorize(credentials) {
        const inputEmail = String(credentials?.email || "").trim().toLowerCase();
        const inputPassword = String(credentials?.password || "");

        if (!inputEmail || !inputPassword) return null;

        // 1. Tài khoản Owner Admin chính
        if (inputEmail === OWNER_ADMIN_EMAIL && verifyOwnerPassword(inputPassword)) {
          return {
            id: "owner-admin-id",
            email: OWNER_ADMIN_EMAIL,
            name: "Quân Admin",
          };
        }

        // 2. Tài khoản nhân sự nội bộ do Admin cấp trong Database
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
          },
        });

        if (!dbUser || !dbUser.active || !dbUser.passwordHash) {
          return null;
        }

        if (!verifyPassword(inputPassword, dbUser.passwordHash)) {
          return null;
        }

        return {
          id: dbUser.id,
          email: dbUser.email,
          name: dbUser.name || dbUser.email,
          image: dbUser.image,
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
