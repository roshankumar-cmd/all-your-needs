import { NextResponse } from "next/server";
import { z } from "zod";
import { createPublicSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const subscribeSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(16)
    .max(2048)
    .refine((v) => v.startsWith("https://"), "Invalid push endpoint."),
  keys: z.object({
    p256dh: z.string().trim().min(16).max(512),
    auth: z.string().trim().min(8).max(256),
  }),
  branchCode: z.string().trim().max(24).nullable().optional(),
  semesterNumber: z.number().int().min(1).max(8).nullable().optional(),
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

  const parsed = subscribeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Invalid subscription.",
      },
      { status: 400 }
    );
  }

  const supabase = createPublicSupabaseClient();
  const userAgent = request.headers.get("user-agent") ?? "";
  const { error } = await supabase.rpc("upsert_push_subscription", {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
    p_branch_code: parsed.data.branchCode || null,
    p_semester_number: parsed.data.semesterNumber ?? null,
    p_user_agent: userAgent.slice(0, 256),
  });

  if (error) {
    console.error("[POST /api/push/subscribe]", error);
    return NextResponse.json(
      {
        ok: false,
        message:
          error.code === "42883"
            ? "Push subscription table not ready yet."
            : "Could not save push subscription.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
