import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const { data, error } = await gate.admin!.db
    .from("getkey_settings").select("id,mode,enabled,updated_at").eq("id", 1).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data ?? { id: 1, mode: "link4m", enabled: true } });
}

export async function PATCH(request: Request) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const mode = body.mode;
  const enabled = body.enabled;
  if (mode !== undefined && mode !== "link4m" && mode !== "key_free") {
    return NextResponse.json({ error: "Mode không hợp lệ." }, { status: 400 });
  }
  if (enabled !== undefined && typeof enabled !== "boolean") {
    return NextResponse.json({ error: "Trạng thái enabled không hợp lệ." }, { status: 400 });
  }
  const db = gate.admin!.db;
  const { data: current, error: readError } = await db.from("getkey_settings")
    .select("mode,enabled").eq("id", 1).maybeSingle();
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 });
  const patch = {
    id: 1,
    mode: mode ?? current?.mode ?? "link4m",
    enabled: enabled ?? current?.enabled ?? true,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from("getkey_settings")
    .upsert(patch, { onConflict: "id" })
    .select("id,mode,enabled,updated_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ settings: data });
}
