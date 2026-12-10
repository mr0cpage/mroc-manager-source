import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import KeyDisplay from "./KeyDisplay";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "MR0C License Key",
  robots: { index: false, follow: false },
};

type PageProps = { params: Promise<{ publicId: string }> };

const PUBLIC_ID_PATTERN = /^[a-f0-9]{16,64}$/i;

// Public page — no admin auth. Security relies on public_id being a random,
// unguessable token (see src/lib/publicId.ts), not on hiding this route.
// Only ever queries license_shortlinks by the exact public_id in the URL,
// and only ever returns the License Key text + status to the browser:
// no admin info, no device info, no internal ids, no arbitrary lookups.
export default async function PublicKeyPage({ params }: PageProps) {
  const { publicId } = await params;

  if (!PUBLIC_ID_PATTERN.test(publicId)) notFound();

  const db = createServiceClient();

  const { data: link } = await db
    .from("license_shortlinks")
    .select("license_id")
    .eq("public_id", publicId)
    .maybeSingle();

  if (!link) notFound();

  const { data: license } = await db
    .from("license_keys")
    .select("key,status,is_permanent,expires_at")
    .eq("id", link.license_id)
    .maybeSingle();

  if (!license) notFound();

  const expired =
    !license.is_permanent &&
    !!license.expires_at &&
    new Date(license.expires_at).getTime() < Date.now();

  return (
    <KeyDisplay
      licenseKey={license.key}
      revoked={license.status === "revoked"}
      expired={expired}
    />
  );
}
