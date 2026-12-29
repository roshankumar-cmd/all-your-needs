import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const VERIFIED_USER_HEADER = "x-ayn-verified-uid";
const VERIFIED_TTL_MS = 60_000;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getHeaderSigningSecret(): string | null {
  // Dedicated signing secret for internal middleware->RSC header;
  // when unset, getCurrentAdmin() safely falls back to supabase.auth.getUser().
  return process.env.INTERNAL_HEADER_SECRET || null;
}

async function hmacSignHex(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signVerifiedUserHeader(userId: string): Promise<string | null> {
  const secret = getHeaderSigningSecret();
  if (!secret || !UUID_REGEX.test(userId)) return null;
  const ts = Date.now().toString();
  const payload = `${userId}.${ts}`;
  const sig = await hmacSignHex(secret, payload);
  return `${payload}.${sig}`;
}

export async function verifyVerifiedUserHeader(token: string | null): Promise<string | null> {
  if (!token) return null;
  const secret = getHeaderSigningSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, tsStr, sig] = parts;
  if (!userId || !tsStr || !sig || !UUID_REGEX.test(userId)) return null;

  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > VERIFIED_TTL_MS) {
    return null;
  }

  const expected = await hmacSignHex(secret, `${userId}.${tsStr}`);
  if (expected.length !== sig.length) return null;

  // Constant-time comparison
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  }
  return diff === 0 ? userId : null;
}

export async function updateSession(request: NextRequest) {
  // Always strip any client-supplied internal header to prevent spoofing.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(VERIFIED_USER_HEADER);

  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  });

  if (!isSupabaseConfigured()) {
    return supabaseResponse;
  }

  const pathname = request.nextUrl.pathname;
  const fullNext = `${pathname}${request.nextUrl.search}`;
  const isLoginRoute = pathname === "/admin/login";

  if (isLoginRoute) {
    return supabaseResponse;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  if (!hasAuthCookie) {
    if (pathname.startsWith("/admin")) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.search = "";
      loginUrl.searchParams.set("next", fullNext);
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const pendingCookies = new Map<
    string,
    { name: string; value: string; options: CookieOptions }
  >();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach((cookie) => {
            pendingCookies.set(cookie.name, cookie);
            request.cookies.set(cookie.name, cookie.value);
          });
          const cookieHeader = request.cookies.toString();
          if (cookieHeader) {
            requestHeaders.set("cookie", cookieHeader);
          } else {
            requestHeaders.delete("cookie");
          }
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          });
          pendingCookies.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (pathname.startsWith("/admin") && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", fullNext);
    const redirectResponse = NextResponse.redirect(loginUrl);
    pendingCookies.forEach(({ name, value, options }) =>
      redirectResponse.cookies.set(name, value, options)
    );
    return redirectResponse;
  }

  // Pass an HMAC-signed, short-lived verified user token to RSC so getCurrentAdmin()
  // avoids a redundant second supabase.auth.getUser() HTTPS round-trip safely.
  if (user) {
    const signedToken = await signVerifiedUserHeader(user.id);
    if (signedToken) {
      requestHeaders.set(VERIFIED_USER_HEADER, signedToken);
      supabaseResponse = NextResponse.next({
        request: { headers: requestHeaders },
      });
      pendingCookies.forEach(({ name, value, options }) =>
        supabaseResponse.cookies.set(name, value, options)
      );
    }
  }

  return supabaseResponse;
}
