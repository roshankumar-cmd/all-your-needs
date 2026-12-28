import { NextResponse, type NextRequest } from "next/server";
import { updateSession, VERIFIED_USER_HEADER } from "@/lib/supabase/middleware";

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

function getClientIp(request: NextRequest): string | null {
  return (
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Canonicalize uppercase branch/semester URLs (e.g. /CSE/SEM-1/notes -> /cse/sem-1/notes)
  const studentRouteMatch = pathname.match(/^\/([^/]+)\/(sem-\d+)(\/.*)?$/i);
  if (studentRouteMatch) {
    const [, rawBranch, rawSem, rest = ""] = studentRouteMatch;
    const lowerBranch = rawBranch.toLowerCase();
    const lowerSem = rawSem.toLowerCase();
    if (rawBranch !== lowerBranch || rawSem !== lowerSem) {
      const url = request.nextUrl.clone();
      url.pathname = `/${lowerBranch}/${lowerSem}${rest}`;
      return NextResponse.redirect(url, 308);
    }
    if (!request.headers.has(VERIFIED_USER_HEADER)) {
      return NextResponse.next();
    }
    const cleanHeaders = new Headers(request.headers);
    cleanHeaders.delete(VERIFIED_USER_HEADER);
    return NextResponse.next({ request: { headers: cleanHeaders } });
  }

  const ip = getClientIp(request);

  // Throttle public contact POST floods (skip shared bucket when IP is absent)
  if (pathname === "/contact" && request.method === "POST") {
    if (ip && isRateLimited(`contact:${ip}`, 15)) {
      return new NextResponse("Too many requests. Please try again shortly.", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
    const cleanHeaders = new Headers(request.headers);
    cleanHeaders.delete(VERIFIED_USER_HEADER);
    return NextResponse.next({ request: { headers: cleanHeaders } });
  }

  // Throttle brute-force / scraping attempts on /admin and /api
  if (pathname.startsWith("/admin") || pathname.startsWith("/api")) {
    const max = request.method === "POST" ? 30 : 90;
    if (ip && isRateLimited(`admin:${ip}:${request.method}`, max)) {
      return new NextResponse("Too many requests. Please wait a minute.", {
        status: 429,
        headers: { "Retry-After": "60" },
      });
    }
  }

  if (pathname.startsWith("/admin")) {
    return await updateSession(request);
  }

  if (!request.headers.has(VERIFIED_USER_HEADER)) {
    return NextResponse.next();
  }
  const cleanHeaders = new Headers(request.headers);
  cleanHeaders.delete(VERIFIED_USER_HEADER);
  return NextResponse.next({ request: { headers: cleanHeaders } });
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/:path*",
    "/contact",
    "/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml|.*\\..*).*)",
  ],
};
