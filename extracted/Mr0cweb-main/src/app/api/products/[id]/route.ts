import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

  if (body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 120) {
      return NextResponse.json(
        { error: "Tên sản phẩm không hợp lệ." },
        { status: 400 }
      );
    }
    updates.name = name;
  }

  if (body.is_active !== undefined) {
    updates.is_active = Boolean(body.is_active);
  }

  if (body.description !== undefined) {
    const description =
      typeof body.description === "string"
        ? body.description.trim().slice(0, 2000) || null
        : null;
    updates.description = description;
  }

  if (body.current_version !== undefined) {
    const currentVersion =
      typeof body.current_version === "string"
        ? body.current_version.trim().slice(0, 40) || null
        : null;
    updates.current_version = currentVersion;
  }

  if (Object.keys(updates).length <= 1) {
    return NextResponse.json({ error: "Không có thay đổi." }, { status: 400 });
  }

  const { data, error } = await gate.admin!.db
    .from("products")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ product: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  const { id } = await context.params;

  const { data: product, error: fetchErr } = await gate.admin!.db
    .from("products")
    .select("id, product_id, name")
    .eq("id", id)
    .single();

  if (fetchErr || !product) {
    return NextResponse.json({ error: "Không tìm thấy sản phẩm." }, { status: 404 });
  }

  const { count, error: countErr } = await gate.admin!.db
    .from("license_key_products")
    .select("*", { count: "exact", head: true })
    .eq("product_id", product.product_id);

  if (countErr) {
    return NextResponse.json({ error: countErr.message }, { status: 500 });
  }

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      {
        error: `Không thể xóa sản phẩm "${product.name}" vì còn ${count} license liên quan. Hãy vô hiệu hóa hoặc gỡ quyền khỏi các key trước.`,
      },
      { status: 409 }
    );
  }

  const { error } = await gate.admin!.db.from("products").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
