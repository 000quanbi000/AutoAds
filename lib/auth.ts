import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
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

const hasGoogleOAuth = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  providers: [
    ...(hasGoogleOAuth
      ? [
          Google({
            clientId: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          }),
        ]
      : []),
    Credentials({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const allowDemoAdmin =
          process.env.NODE_ENV !== "production" || process.env.ALLOW_DEMO_ADMIN === "true";
        if (!allowDemoAdmin) {
          return null;
        }

        const inputEmail = String(credentials?.email || "").trim().toLowerCase();
        const inputPassword = String(credentials?.password || "");

        const expectedEmail = (process.env.DEMO_ADMIN_EMAIL || "admin@autoads.com").toLowerCase();
        const expectedPassword = process.env.DEMO_ADMIN_PASSWORD || "admin";

        if (inputEmail === expectedEmail && inputPassword === expectedPassword) {
          return {
            id: "admin-dev-id",
            email: expectedEmail,
            name: "System Admin",
          };
        }
        return null;
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.email) {
        const superadminEmail = process.env.SUPERADMIN_EMAIL;
        const expectedDemoEmail = (process.env.DEMO_ADMIN_EMAIL || "admin@autoads.com").toLowerCase();
        const isSuper =
          (superadminEmail && user.email.toLowerCase() === superadminEmail.toLowerCase()) ||
          user.email.toLowerCase() === expectedDemoEmail;

        try {
          const dbUser = await db.user.upsert({
            where: { email: user.email },
            update: {
              name: user.name,
              image: user.image,
              ...(isSuper ? { role: "ADMIN", active: true } : {}),
            },
            create: {
              email: user.email,
              name: user.name,
              image: user.image,
              role: isSuper ? "ADMIN" : "VIEWER",
              active: true,
            },
            select: { id: true, role: true },
          });

          token.sub = dbUser.id;
          token["role"] = dbUser.role;
        } catch (err) {
          console.error("[Auth] DB upsert warning, falling back to session token role:", err);
          token.sub = user.id || "admin-dev-id";
          token["role"] = isSuper ? "ADMIN" : "VIEWER";
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub as string;
        session.user.role = (token["role"] as Role) ?? "VIEWER";
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
