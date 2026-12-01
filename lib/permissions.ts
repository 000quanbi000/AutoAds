import type { Role } from "@prisma/client";

type Resource = "posts" | "scripts" | "users" | "settings" | "analytics" | "calendar";
type Action = "read" | "write" | "delete";

const permissions: Record<Role, Record<Resource, Action[]>> = {
  ADMIN: {
    posts: ["read", "write", "delete"],
    scripts: ["read", "write", "delete"],
    users: ["read", "write", "delete"],
    settings: ["read", "write"],
    analytics: ["read"],
    calendar: ["read", "write"],
  },
  USER: {
    posts: ["read", "write"],
    scripts: ["read", "write"],
    users: [],
    settings: [],
    analytics: ["read"],
    calendar: ["read", "write"],
  },
  VIEWER: {
    posts: ["read"],
    scripts: ["read"],
    users: [],
    settings: [],
    analytics: ["read"],
    calendar: ["read"],
  },
};

export function canAccess(role: Role, resource: Resource, action: Action): boolean {
  return permissions[role]?.[resource]?.includes(action) ?? false;
}

export function requireRole(userRole: Role, requiredRoles: Role[]): boolean {
  return requiredRoles.includes(userRole);
}

export const ROLE_HIERARCHY: Record<Role, number> = {
  ADMIN: 3,
  USER: 2,
  VIEWER: 1,
};

export function hasMinimumRole(userRole: Role, minimumRole: Role): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[minimumRole];
}

/** Quick helper for API routes: ADMIN and USER can write */
export function canEdit(role: string): boolean {
  return role === "ADMIN" || role === "USER";
}
