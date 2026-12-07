import NextAuth from "next-auth";
import { authConfig } from "./auth.config";

const { auth } = NextAuth(authConfig);

const publicRoutes = ["/login", "/403", "/invite/accept"];

const roleRoutes: Record<string, string[]> = {
  "/users": ["ADMIN"],
  "/settings": ["ADMIN", "USER"],
  "/launcher": ["ADMIN", "USER"],
  "/audit": ["ADMIN"],
};

export default auth(function proxy(req) {
  const { pathname } = req.nextUrl;
  const session = req.auth;

  // Allow public routes
  if (publicRoutes.some((route) => pathname.startsWith(route))) {
    return undefined;
  }

  // Redirect to login if not authenticated
  if (!session) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return Response.redirect(loginUrl);
  }

  // Check role-based access
  for (const [route, allowedRoles] of Object.entries(roleRoutes)) {
    if (
      pathname.startsWith(route) &&
      !allowedRoles.includes((session.user as { role?: string })?.role ?? "VIEWER")
    ) {
      return Response.redirect(new URL("/403", req.url));
    }
  }

  return undefined;
});

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
