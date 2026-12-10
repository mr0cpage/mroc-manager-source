import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { CookieOptions } from "@supabase/ssr";

export async function createAuthClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(
          cookiesToSet: {
            name: string;
            value: string;
            options?: CookieOptions;
          }[]
        ) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Server components cannot always mutate cookies.
            // Middleware refreshes sessions.
          }
        },
      },
    }
  );
}

// Service-role client: bypasses RLS. Server-side only — this file is never
// imported by a "use client" component, and SUPABASE_SERVICE_ROLE_KEY has no
// NEXT_PUBLIC_ prefix, so it is never bundled to the browser. Used by
// requireAdmin() after it has already verified an admin session, and by the
// public /key/[publicId] page, which looks up exactly one row by a random
// public_id and returns only the License Key text — no admin or device data.
export function createServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
}
