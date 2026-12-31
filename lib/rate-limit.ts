/**
 * Bộ giới hạn tần suất request phân tán (Distributed Rate Limiter):
 * - Production (Vercel Serverless): Tự động dùng Upstash Redis REST API (atomic INCR + PEXPIRE + PTTL)
 *   khi cấu hình `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (chia sẻ chuẩn giữa mọi Lambda instance).
 * - Fallback: Tự động hạ về In-memory Sliding Window nếu chưa cấu hình Upstash hoặc Redis tạm gián đoạn.
 */

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  backend?: "upstash" | "memory";
}

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
let lastCleanup = Date.now();

function cleanupOldBuckets(now: number, maxWindowMs: number) {
  if (now - lastCleanup < 60_000) return;
  lastCleanup = now;
  for (const [key, bucket] of buckets.entries()) {
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < maxWindowMs);
    if (bucket.timestamps.length === 0) {
      buckets.delete(key);
    }
  }
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  cleanupOldBuckets(now, Math.max(windowMs, 15 * 60_000));

  const bucket = buckets.get(key) || { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] || now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      backend: "memory",
    };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    retryAfterSeconds: 0,
    backend: "memory",
  };
}

/**
 * Distributed Rate Limiter qua Upstash Redis REST Pipeline (không cần cài thêm SDK nặng),
 * tự động fallback về in-memory nếu chưa khai báo UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN.
 */
export async function checkRateLimitAsync(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (!redisUrl || !redisToken) {
    return checkRateLimit(key, maxRequests, windowMs);
  }

  try {
    const redisKey = `autoads:rl:${key}`;
    const res = await fetch(`${redisUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, String(windowMs), "NX"],
        ["PTTL", redisKey],
      ]),
      cache: "no-store",
    });

    if (!res.ok) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const data = (await res.json()) as Array<{ result?: number; error?: string }>;
    if (!Array.isArray(data) || data.length < 3) {
      return checkRateLimit(key, maxRequests, windowMs);
    }

    const count = Number(data[0]?.result ?? 0);
    const pttlMs = Number(data[2]?.result ?? windowMs);
    const retryAfterSeconds = Math.max(1, Math.ceil((pttlMs > 0 ? pttlMs : windowMs) / 1000));

    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
        backend: "upstash",
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds: 0,
      backend: "upstash",
    };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}
