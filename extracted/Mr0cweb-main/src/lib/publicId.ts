import { randomBytes } from "crypto";

// 16 random bytes -> 32 hex chars. Not derived from any database id, so it
// cannot be guessed by enumerating sequential ids.
export function makePublicId(): string {
  return randomBytes(16).toString("hex");
}
