import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { resolveSiteOrigin } from "@/lib/siteUrl";
import { makePublicId } from "@/lib/publicId";

export const dynamic = "force-dynamic";
type LinkRow = {
  license_id: string;
  short_url: string | null;
  created_at: string;
  public_id: string | null;
  source: string | null;
  status: "pending" | "ready" | "failed";
};
function isHttpUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:"; }
  catch { return false; }
}

export async function GET(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const q = request.nextUrl.searchParams.get("q")?.trim().toUpperCase() ?? "";
  const status = request.nextUrl.searchParams.get("status") ?? "all";
  const db = gate.admin!.db;
  const origin = resolveSiteOrigin(request);
  const [{ data: keys, error: keyError }, { data: links, error: linkError }] = await Promise.all([
    db.from("license_keys").select("id,key,status,created_at,expires_at").order("created_at", { ascending: false }),
    db.from("license_shortlinks").select("license_id,short_url,created_at,public_id,source,status"),
  ]);
  if (keyError) return NextResponse.json({ error: keyError.message }, { status: 500 });
  if (linkError) return NextResponse.json({ error: linkError.message }, { status: 500 });

  const keyList = (keys ?? []) as Array<{ id: string; key: string; status: string; created_at: string; expires_at: string | null }>;
  const linkList = (links ?? []) as LinkRow[];
  const linkMap = new Map<string, LinkRow>(linkList.map((row) => [row.license_id, row]));
  let rows = keyList.map((key) => {
    const link = linkMap.get(key.id);
    return {
      ...key,
      short_url: link?.short_url ?? null,
      shortlink_created_at: link?.created_at ?? null,
      shortlink_status: link?.status === "ready" ? "linked" : link ? "unlinked" : "unlinked",
      generation_status: link?.status ?? null,
      source: link?.source ?? null,
      key_page_url: link?.status === "ready" && link.public_id ? `${origin}/key/${link.public_id}` : null,
    };
  });
  if (q) rows = rows.filter((row) => String(row.key).toUpperCase().includes(q));
  if (status === "linked") rows = rows.filter((row) => row.shortlink_status === "linked");
  if (status === "unlinked") rows = rows.filter((row) => row.shortlink_status === "unlinked");
  return NextResponse.json({ rows, stats: {
    total: keys?.length ?? 0,
    linked: linkList.filter((row) => row.status === "ready").length,
    unlinked: (keys ?? []).filter((key) => !linkMap.has(key.id)).length,
    processing_or_failed: linkList.filter((row) => row.status !== "ready").length,
  } });
}

// Import already-created short URLs. Any existing reservation/link is skipped.
export async function POST(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;
  const body = await request.json().catch(() => ({}));
  const records = Array.isArray(body.records) ? body.records : [];
  if (!records.length || records.length > 500) return NextResponse.json({ error: "Hãy gửi từ 1 đến 500 bản ghi." }, { status: 400 });
  const normalized: { license_key: string; short_url: string }[] = records.map((item: unknown) => {
    const row = item as Record<string, unknown>;
    return { license_key: typeof row.license_key === "string" ? row.license_key.trim() : "", short_url: typeof row.short_url === "string" ? row.short_url.trim() : "" };
  });
  if (normalized.some((row) => !row.license_key || !isHttpUrl(row.short_url))) return NextResponse.json({ error: "Mỗi dòng cần có License Key và URL http(s) hợp lệ." }, { status: 400 });
  const unique = new Map<string, string>();
  for (const row of normalized) {
    const key = row.license_key.toUpperCase();
    if (unique.has(key)) return NextResponse.json({ error: `License Key bị lặp trong dữ liệu nhập: ${key}` }, { status: 400 });
    unique.set(key, row.short_url);
  }
  const db = gate.admin!.db;
  const { data: keyRows, error: keyError } = await db.from("license_keys").select("id,key").in("key", [...unique.keys()]);
  if (keyError) return NextResponse.json({ error: keyError.message }, { status: 500 });
  const keyMap = new Map<string, string>((keyRows ?? []).map((row: { key: string; id: string }) => [String(row.key).toUpperCase(), row.id]));
  const missing = [...unique.keys()].filter((key) => !keyMap.has(key));
  if (missing.length) return NextResponse.json({ error: `Không tìm thấy License Key: ${missing.slice(0, 5).join(", ")}` }, { status: 400 });
  const ids = [...unique.keys()].map((key) => keyMap.get(key)!);
  const { data: existing, error: existingError } = await db.from("license_shortlinks").select("license_id").in("license_id", ids);
  if (existingError) return NextResponse.json({ error: existingError.message }, { status: 500 });
  const existingIds = new Set<string>((existing ?? []).map((row: { license_id: string }) => row.license_id));
  const inserts = [...unique.entries()]
    .filter(([key]) => !existingIds.has(keyMap.get(key)!))
    .map(([key, short_url]) => ({
      license_id: keyMap.get(key)!,
      short_url,
      public_id: makePublicId(),
      status: "ready",
      source: "manual",
      created_by: gate.admin!.user.id,
    }));
  if (inserts.length) {
    const { error } = await db.from("license_shortlinks").insert(inserts);
    if (error) return NextResponse.json({ error: error.message, inserted: 0, skipped: existingIds.size }, { status: 409 });
  }
  return NextResponse.json({ inserted: inserts.length, skipped: existingIds.size, message: `Đã lưu ${inserts.length} link; bỏ qua ${existingIds.size} key đã có link.` });
}
