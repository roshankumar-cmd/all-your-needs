import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// Lightweight in-isolate sliding-window rate limiter (defense-in-depth).
// Pair with Vercel Dashboard -> Firewall rules for global edge enforcement.
const WINDOW_MS = 60_000;
const hitBuckets = new Map<string, number[]>();

function isRateLimited(key: string, maxRequests: number): boolean {
  const now = Date.now();
  const recent = (hitBuckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= maxRequests) {
    hitBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  hitBuckets.set(key, recent);

  if (hitBuckets.size > 3000) {
    for (const [k, list] of hitBuckets.entries()) {
      if (list.every((t) => now - t >= WINDOW_MS)) {
        hitBuckets.delete(k);
      }
    }
  }
  return false;
}

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const ip = getClientIp(request);

  // Throttle public contact POST floods
  if (pathname === "/contact" && request.method === "POST") {
    if (isRateLimited(`contact:${ip}`, 15)) {
      return new NextResponse("Too many requests. Please try again shortly.", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
    return NextResponse.next();
  }

  // Throttle brute-force / scraping attempts on /admin and /api
  if (pathname.startsWith("/admin") || pathname.startsWith("/api")) {
    const max = request.method === "POST" ? 30 : 90;
    if (isRateLimited(`admin:${ip}:${request.method}`, max)) {
      return new NextResponse("Too many requests. Please wait a minute.", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
  }

  if (pathname.startsWith("/admin")) {
    return await updateSession(request);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/:path*", "/contact"],
};
