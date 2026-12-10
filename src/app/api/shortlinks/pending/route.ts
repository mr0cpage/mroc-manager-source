import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
const MAX_LIMIT = 200;

// Only keys with neither a saved shortlink nor a previous generation job are
// eligible. Failed/ambiguous jobs are deliberately excluded to prevent
// automatic duplicate calls to the external provider.
export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const requested = Number(request.nextUrl.searchParams.get("limit") ?? 20);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, MAX_LIMIT) : 20;
  const db = gate.admin!.db;

  const [{ data: keys, error: keyError }, { data: links, error: linkError }, { data: jobs, error: jobError }] = await Promise.all([
    db.from("license_keys").select("id,key").order("created_at", { ascending: true }),
    db.from("license_shortlinks").select("license_id"),
    db.from("license_shortlink_jobs").select("license_id,status"),
  ]);

  if (keyError) return NextResponse.json({ error: keyError.message }, { status: 500 });
  if (linkError) return NextResponse.json({ error: linkError.message }, { status: 500 });
  if (jobError) return NextResponse.json({ error: jobError.message }, { status: 500 });

  const blockedIds = new Set<string>([
    ...(links ?? []).map((row) => row.license_id as string),
    ...(jobs ?? []).map((row) => row.license_id as string),
  ]);
  const eligible = (keys ?? []).filter((row) => !blockedIds.has(row.id as string));

  return NextResponse.json({
    total_unlinked: eligible.length,
    items: eligible.slice(0, limit).map((row) => ({ id: row.id, key: row.key })),
  });
}
