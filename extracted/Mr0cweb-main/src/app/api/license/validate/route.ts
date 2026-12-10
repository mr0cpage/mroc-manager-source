import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

// CORS: allow any origin for product clients (extensions, desktop, websites).
// Validation itself is authenticated by the license key + device_id.
function corsHeaders(origin: string | null) {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", origin || "*");
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return headers;
}

export async function OPTIONS(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(request.headers.get("origin")),
  });
}

export async function POST(request: NextRequest) {
  const headers = corsHeaders(request.headers.get("origin"));

  try {
    const body = await request.json().catch(() => ({}));

    const key =
      typeof body.key === "string" ? body.key.trim().toUpperCase() : "";
    const productId =
      typeof body.product_id === "string"
        ? body.product_id.trim().toLowerCase()
        : "";
    const deviceId =
      typeof body.device_id === "string" ? body.device_id.trim() : "";
    const deviceName =
      typeof body.device_name === "string"
        ? body.device_name.trim().slice(0, 80) || null
        : null;

    if (!key || key.length > 100 || !deviceId || deviceId.length > 128) {
      return NextResponse.json(
        {
          valid: false,
          message: "Missing or invalid key / device_id",
          code: "missing_params",
        },
        { status: 400, headers }
      );
    }

    if (!productId || productId.length > 64) {
      return NextResponse.json(
        {
          valid: false,
          message: "Missing or invalid product_id",
          code: "missing_params",
        },
        { status: 400, headers }
      );
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
      return NextResponse.json(
        {
          valid: false,
          message: "Server configuration error",
          code: "server_error",
        },
        { status: 500, headers }
      );
    }

    const supabase = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await supabase.rpc("validate_license_device", {
      p_key: key,
      p_product_id: productId,
      p_device_id: deviceId,
      p_device_name: deviceName,
    });

    if (error) {
      console.error("License RPC error:", error.message);
      return NextResponse.json(
        {
          valid: false,
          message: "Server error during validation",
          code: "server_error",
        },
        { status: 500, headers }
      );
    }

    if (!data || typeof data.valid !== "boolean") {
      return NextResponse.json(
        {
          valid: false,
          message: "Unexpected server response",
          code: "server_error",
        },
        { status: 500, headers }
      );
    }

    const status = data.valid ? 200 : 403;
    return NextResponse.json(data, { status, headers });
  } catch (error) {
    console.error("License validation error:", error);
    return NextResponse.json(
      {
        valid: false,
        message: "Server error",
        code: "server_error",
      },
      { status: 500, headers }
    );
  }
}
