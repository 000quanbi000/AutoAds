import { captureException } from "@/lib/sentry";

export async function register() {
  // Next.js 16 server instrumentation entry point
}

/**
 * Tự động bắt mọi lỗi server chưa được xử lý (Route Handlers, Server Components, Server Actions)
 * và đẩy về Sentry (khi có SENTRY_DSN trên Vercel).
 */
export async function onRequestError(
  err: { digest?: string } & Error,
  request: {
    path: string;
    method: string;
    headers: Record<string, string | string[] | undefined>;
  },
  context: {
    routerKind: string;
    routePath: string;
    routeType: string;
  }
) {
  await captureException(err, {
    tags: {
      routerKind: context.routerKind,
      routeType: context.routeType,
      routePath: context.routePath,
    },
    extra: {
      digest: err.digest,
    },
    request: {
      url: request.path,
      method: request.method,
    },
  });
}
