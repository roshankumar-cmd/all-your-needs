import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawPath = request.nextUrl.searchParams.get("path") ?? "";
  let path = rawPath;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (
    !path ||
    path.length > 300 ||
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/")
  ) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const isMain = admin.profile.role === "main_admin";
  const ownsFile = path.startsWith(`${admin.userId}/`);
  if (!isMain && !ownsFile) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "Preview service is temporarily unavailable." },
      { status: 503 }
    );
  }

  const adminClient = createAdminSupabaseClient();
  const { data, error } = await adminClient.storage
    .from("pending-docs")
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl);
}
