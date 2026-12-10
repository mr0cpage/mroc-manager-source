export type Product = {
  id: string;
  product_id: string;
  name: string;
  description?: string | null;
  current_version?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
  license_count?: number;
  device_count?: number;
};

export type LicenseDevice = {
  id: string;
  license_id: string;
  device_id: string;
  device_name: string | null;
  first_seen_at: string;
  last_seen_at: string;
  revoked?: boolean;
  revoked_at?: string | null;
  license_key?: string;
  license_status?: "active" | "revoked";
  device_limit?: number;
  product_ids?: string[];
};

export type LicenseKey = {
  id: string;
  key: string;
  status: "active" | "revoked";
  device_limit: number;
  duration_seconds: number | null;
  is_permanent: boolean;
  activated_at: string | null;
  expires_at: string | null;
  created_at: string;
  created_by?: string | null;
  notes?: string | null;
  products?: Product[];
  product_ids?: string[];
  devices_used?: number;
  devices?: LicenseDevice[];
};

export type DurationInput = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  permanent: boolean;
};

export function durationToSeconds(d: DurationInput): number | null {
  if (d.permanent) return null;
  const total =
    d.days * 86400 + d.hours * 3600 + d.minutes * 60 + d.seconds;
  return total;
}

export function formatDuration(seconds: number | null, permanent: boolean): string {
  if (permanent || seconds === null) return "Vĩnh viễn";
  if (seconds <= 0) return "0 giây";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} ngày`);
  if (hours) parts.push(`${hours} giờ`);
  if (minutes) parts.push(`${minutes} phút`);
  if (secs) parts.push(`${secs} giây`);
  return parts.join(" ") || "0 giây";
}
