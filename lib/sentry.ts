/**
 * Tự động che dấu mọi API Key / Access Token / Bot Token (tương thích cả Edge Runtime & Node.js)
 */
function scrubSecretsEdgeSafe(input: unknown): string {
  const raw =
    input instanceof Error ? input.message : typeof input === "string" ? input : String(input ?? "");
  return raw
    .replace(/access_token=[^&\s"']+/gi, "access_token=[REDACTED]")
    .replace(/secret=[^&\s"']+/gi, "secret=[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/\bEAA[A-Za-z0-9]{20,}\b/g, "EAA[REDACTED]")
    .replace(/bot\d{6,}:[A-Za-z0-9_-]{20,}/g, "bot[REDACTED]");
}

function generateEventId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID().replace(/-/g, "");
  }
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

export interface ParsedSentryDsn {
  publicKey: string;
  host: string;
  projectId: string;
  envelopeUrl: string;
}

/**
 * Giải mã chuỗi SENTRY_DSN chuẩn (VD: https://<key>@o123456.ingest.sentry.io/789012)
 */
export function parseSentryDsn(rawDsn?: string | null): ParsedSentryDsn | null {
  if (!rawDsn) return null;
  try {
    const u = new URL(rawDsn.trim());
    const publicKey = u.username;
    const projectId = u.pathname.replace(/^\/+|\/+$/g, "");
    if (!publicKey || !projectId || !u.host) return null;
    const protocol = u.protocol === "http:" ? "http:" : "https:";
    return {
      publicKey,
      host: u.host,
      projectId,
      envelopeUrl: `${protocol}//${u.host}/api/${projectId}/envelope/`,
    };
  } catch {
    return null;
  }
}

export interface SentryCaptureContext {
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  request?: {
    url?: string;
    method?: string;
  };
  level?: "fatal" | "error" | "warning" | "info";
}

function parseStackFrames(stack?: string) {
  if (!stack) return [];
  const lines = stack.split("\n").slice(1, 25);
  return lines
    .map((line) => {
      const cleaned = scrubSecretsEdgeSafe(line.trim());
      const match = cleaned.match(/at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?/);
      if (match) {
        return {
          function: match[1] || "<anonymous>",
          filename: match[2],
          lineno: Number(match[3]) || undefined,
          colno: Number(match[4]) || undefined,
        };
      }
      return { function: cleaned };
    })
    .reverse();
}

/**
 * Gửi ngoại lệ tự động lên Sentry qua chuẩn Envelope API (0 thư viện nặng, không xung đột Turbopack,
 * tự động che dấu mọi API Key / Token bằng redactSecrets trước khi gửi).
 */
export async function captureException(
  error: unknown,
  context: SentryCaptureContext = {}
): Promise<{ sent: boolean; eventId?: string; reason?: string }> {
  const dsn = parseSentryDsn(process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (!dsn) {
    return { sent: false, reason: "SENTRY_DSN chưa cấu hình" };
  }

  try {
    const eventId = generateEventId();
    const errObj = error instanceof Error ? error : new Error(String(error ?? "Unknown error"));
    const safeType = errObj.name || "Error";
    const safeMessage = scrubSecretsEdgeSafe(errObj.message || String(error));
    const frames = parseStackFrames(errObj.stack);

    const safeExtra: Record<string, unknown> = {};
    if (context.extra) {
      for (const [k, v] of Object.entries(context.extra)) {
        safeExtra[k] = typeof v === "string" ? scrubSecretsEdgeSafe(v) : v;
      }
    }

    const eventPayload = {
      event_id: eventId,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: context.level || "error",
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "production",
      release: process.env.VERCEL_GIT_COMMIT_SHA || "autoads-local",
      server_name: process.env.VERCEL_URL || "autoads-server",
      exception: {
        values: [
          {
            type: safeType,
            value: safeMessage,
            stacktrace: frames.length > 0 ? { frames } : undefined,
          },
        ],
      },
      tags: {
        app: "autoads-facebook",
        ...(context.tags || {}),
      },
      extra: safeExtra,
      request: context.request
        ? {
            url: context.request.url ? scrubSecretsEdgeSafe(context.request.url) : undefined,
            method: context.request.method,
          }
        : undefined,
    };

    const envelopeHeader = JSON.stringify({
      event_id: eventId,
      sent_at: new Date().toISOString(),
      dsn: process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN,
    });
    const itemHeader = JSON.stringify({ type: "event" });
    const itemBody = JSON.stringify(eventPayload);
    const envelopeBody = `${envelopeHeader}\n${itemHeader}\n${itemBody}`;

    const res = await fetch(dsn.envelopeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=autoads-nextjs/1.0`,
      },
      body: envelopeBody,
      cache: "no-store",
    });

    return { sent: res.ok, eventId, reason: res.ok ? undefined : `Sentry HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, reason: scrubSecretsEdgeSafe(err) };
  }
}
