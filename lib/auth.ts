import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { createHash, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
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

const ALLOWED_ADMIN_EMAIL = (process.env.ALLOWED_ADMIN_EMAIL || "kyquan1506@gmail.com")
  .trim()
  .toLowerCase();

const ALLOWED_PASSWORD_HASH =
  process.env.ADMIN_PASSWORD_HASH ||
  "5ecca2c1b0b0f88dac2871d3577d44541d1a65cf19da875b2a7d6708b4758343";

function verifyAdminPassword(rawPassword: string): boolean {
  const inputHash = createHash("sha256")
    .update(`autoads-v1:${rawPassword.trim()}`)
    .digest("hex");

  const a = Buffer.from(inputHash, "hex");
  const b = Buffer.from(ALLOWED_PASSWORD_HASH, "hex");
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

        if (inputEmail !== ALLOWED_ADMIN_EMAIL) {
          return null;
        }
        if (!verifyAdminPassword(inputPassword)) {
          return null;
        }

        return {
          id: "owner-admin-id",
          email: ALLOWED_ADMIN_EMAIL,
          name: "Quân Admin",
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
        try {
          const dbUser = await db.user.upsert({
            where: { email: user.email },
            update: {
              name: user.name,
              role: "ADMIN",
              active: true,
            },
            create: {
              email: user.email,
              name: user.name,
              role: "ADMIN",
              active: true,
            },
            select: { id: true, role: true },
          });

          token.sub = dbUser.id;
          token["role"] = dbUser.role;
        } catch (err) {
          console.error("[Auth] DB upsert warning, falling back to ADMIN token:", err);
          token.sub = user.id || "owner-admin-id";
          token["role"] = "ADMIN";
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = (token["role"] as Role) ?? "ADMIN";
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
