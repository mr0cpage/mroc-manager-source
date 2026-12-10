import { createAuthClient, createServiceClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function requireAdmin() {
  const auth = await createAuthClient();
  const {
    data: { user },
    error,
  } = await auth.auth.getUser();

  if (error || !user || user.app_metadata?.role !== "admin") {
    return {
      response: NextResponse.json(
        { error: "Không có quyền truy cập." },
        { status: 401 }
      ),
      admin: null as null,
    };
  }

  const db = createServiceClient();

  return { response: null, admin: { user, db } };
}
