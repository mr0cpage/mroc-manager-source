import type { NextRequest } from "next/server";

// Prefer an explicitly configured site URL (stable across Vercel preview
// deployments); fall back to the request's own origin if it isn't set.
export function resolveSiteOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return request.nextUrl.origin;
}
