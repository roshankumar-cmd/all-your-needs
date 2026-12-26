import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/supabase/config";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // URLSearchParams.get() already decodes once; do not double-decode.
  const path = request.nextUrl.searchParams.get("path") ?? "";

  if (
    !path ||
    path.length > 300 ||
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/") ||
    /[\x00-\x1f\x7f]/.test(path)
  ) {
    return NextResponse.json(
      { error: "Invalid request" },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const isMain = admin.profile.role === "main_admin";
  const ownsFile = path.startsWith(`${admin.userId}/`);
  if (!isMain && !ownsFile) {
    return NextResponse.json(
      { error: "Forbidden" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "Preview service is temporarily unavailable." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const adminClient = createAdminSupabaseClient();
  const { data, error } = await adminClient.storage
    .from("pending-docs")
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: "File not found" },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.redirect(data.signedUrl, { headers: NO_STORE_HEADERS });
}
