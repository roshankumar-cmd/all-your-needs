import { NextRequest, NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const path = request.nextUrl.searchParams.get("path");
  if (!path || path.includes("..") || path.startsWith("/")) {
    return NextResponse.json({ error: "Invalid storage path" }, { status: 400 });
  }

  const isMain = admin.profile.role === "main_admin";
  const ownsFile = path.startsWith(`${admin.userId}/`);
  if (!isMain && !ownsFile) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required to preview private pending PDFs." },
      { status: 500 }
    );
  }

  const adminClient = createAdminSupabaseClient();
  const { data, error } = await adminClient.storage
    .from("pending-docs")
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: error?.message ?? "Failed to sign URL" }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl);
}

