import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const VERIFIED_USER_HEADER = "x-ayn-verified-uid";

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
  const isLoginRoute = pathname === "/admin/login";

  // Login page doesn't require an auth check (avoids wasted round-trips and
  // prevents redirect loops if a deactivated account holds an auth cookie).
  if (isLoginRoute) {
    return supabaseResponse;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.startsWith("sb-"));

  // Skip Supabase network round-trip when there is no session cookie.
  if (!hasAuthCookie) {
    if (pathname.startsWith("/admin")) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  let pendingCookies: { name: string; value: string; options: CookieOptions }[] = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          pendingCookies = cookiesToSet;
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshes session token if expired.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (pathname.startsWith("/admin") && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/admin/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Pass the middleware-verified user ID to RSC so getCurrentAdmin() avoids
  // a redundant second supabase.auth.getUser() HTTPS round-trip on the same request.
  if (user) {
    requestHeaders.set(VERIFIED_USER_HEADER, user.id);
    supabaseResponse = NextResponse.next({
      request: { headers: requestHeaders },
    });
    pendingCookies.forEach(({ name, value, options }) =>
      supabaseResponse.cookies.set(name, value, options)
    );
  }

  return supabaseResponse;
}
