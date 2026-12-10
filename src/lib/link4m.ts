// Server-side only client for the Link4m shorten API. Never called from the
// browser — LINK4M_API_TOKEN has no NEXT_PUBLIC_ prefix and this module is
// only imported from route handlers.

const LINK4M_ENDPOINT = "https://link4m.co/api-shorten/v2";
const REQUEST_TIMEOUT_MS = 10_000;

export type Link4mResult =
  | { ok: true; shortUrl: string }
  | { ok: false; error: string };

export async function shortenWithLink4m(
  destinationUrl: string
): Promise<Link4mResult> {
  const token = process.env.LINK4M_API_TOKEN;
  if (!token) {
    return { ok: false, error: "Thiếu biến môi trường LINK4M_API_TOKEN trên server." };
  }

  const url = `${LINK4M_ENDPOINT}?api=${encodeURIComponent(token)}&url=${encodeURIComponent(
    destinationUrl
  )}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, { method: "GET", signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, error: "Link4m không phản hồi kịp thời (timeout)." };
    }
    return { ok: false, error: "Lỗi mạng khi gọi Link4m." };
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) {
    return { ok: false, error: "Link4m giới hạn tần suất gọi API (429). Thử lại sau." };
  }
  if (!res.ok) {
    return { ok: false, error: `Link4m trả về lỗi HTTP ${res.status}.` };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, error: "Phản hồi Link4m không phải JSON hợp lệ." };
  }

  const payload = (body ?? {}) as Record<string, unknown>;

  if (payload.status !== "success") {
    const message =
      typeof payload.message === "string" && payload.message.trim()
        ? payload.message.trim()
        : "Link4m trả về thất bại.";
    return { ok: false, error: message };
  }

  const shortUrl = payload.shortenedUrl;
  if (typeof shortUrl !== "string" || !/^https?:\/\//i.test(shortUrl)) {
    return { ok: false, error: "Link4m trả về shortenedUrl không hợp lệ." };
  }

  return { ok: true, shortUrl };
}
