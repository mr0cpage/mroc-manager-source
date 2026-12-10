import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { readFile } from "fs/promises";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireAdmin();
  if (gate.response) return gate.response;

  try {
    const filePath = path.join(
      process.cwd(),
      "public",
      "AI_LICENSE_INTEGRATION.txt"
    );
    const content = await readFile(filePath, "utf-8");

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="AI_LICENSE_INTEGRATION.txt"',
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("Guide download error:", err);
    return NextResponse.json(
      { error: "Không tìm thấy file hướng dẫn." },
      { status: 404 }
    );
  }
}
