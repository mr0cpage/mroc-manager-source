import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

const MAX_BULK_DELETE = 500;

// DELETE /api/keys/bulk
// body: { ids: string[] }  (1..500 License Key ids)
//
// Deletes every matching License Key with a single SQL statement (one DELETE
// ... WHERE id IN (...), so it is atomic as a statement: it either applies to
// every matching row or fails outright on a DB error — nothing is "half
// deleted"). Does not touch or replace the existing single-key
// DELETE /api/keys?id=... route. Admin-only, same guard as every other
// license route.
export async function DELETE(request: NextRequest) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const body = await request.json().catch(() => ({}));

  const ids: string[] = Array.isArray(body.ids)
    ? Array.from(
        new Set(
          body.ids.filter(
            (id: unknown): id is string => typeof id === "string" && id.length > 0
          )
        )
      )
    : [];

  if (!ids.length) {
    return NextResponse.json({ error: "Chưa chọn Key nào để xóa." }, { status: 400 });
  }

  if (ids.length > MAX_BULK_DELETE) {
    return NextResponse.json(
      { error: `Chỉ có thể xóa tối đa ${MAX_BULK_DELETE} Key mỗi lần.` },
      { status: 400 }
    );
  }

  const { data: deleted, error } = await gate.admin!.db
    .from("license_keys")
    .delete()
    .in("id", ids)
    .select("id");

  if (error) {
    return NextResponse.json(
      { error: error.message, success_count: 0, failed_count: ids.length },
      { status: 500 }
    );
  }

  const deletedIds = (deleted ?? []).map((row) => row.id as string);

  return NextResponse.json({
    success_count: deletedIds.length,
    failed_count: ids.length - deletedIds.length,
    deleted_ids: deletedIds,
  });
}
