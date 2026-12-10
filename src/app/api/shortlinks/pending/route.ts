import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

const MAX_LIMIT = 200;

// GET /api/shortlinks/pending?limit=N
// Admin-only. Returns up to `limit` License Keys that have no row in
// license_shortlinks yet, plus the true total count of unlinked keys (so the
// client can tell the admin when the requested quantity exceeds what's
// actually available, instead of silently generating more than exists).
export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const requested = Number(request.nextUrl.searchParams.get("limit") ?? 20);
  const limit =
    Number.isInteger(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : 20;

  const db = gate.admin!.db;

  const [{ data: keys, error: keyError }, { data: links, error: linkError }] = await Promise.all([
    db.from("license_keys").select("id,key").order("created_at", { ascending: true }),
    db.from("license_shortlinks").select("license_id"),
  ]);

  if (keyError) return NextResponse.json({ error: keyError.message }, { status: 500 });
  if (linkError) return NextResponse.json({ error: linkError.message }, { status: 500 });

  const linkedIds = new Set((links ?? []).map((row) => row.license_id as string));
  const unlinked = (keys ?? []).filter((row) => !linkedIds.has(row.id as string));

  return NextResponse.json({
    total_unlinked: unlinked.length,
    items: unlinked.slice(0, limit).map((row) => ({ id: row.id, key: row.key })),
  });
}
