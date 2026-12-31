import { NextResponse } from "next/server";
import { z } from "zod";
import { createPublicSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(16).max(2048),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Database not configured." },
      { status: 503 }
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = unsubscribeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Invalid endpoint." },
      { status: 400 }
    );
  }

  const supabase = createPublicSupabaseClient();
  const { error } = await supabase.rpc("delete_push_subscription", {
    p_endpoint: parsed.data.endpoint,
  });

  if (error) {
    console.error("[POST /api/push/unsubscribe]", error);
    return NextResponse.json(
      { ok: false, message: "Could not remove push subscription." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
