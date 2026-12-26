import type { Config } from "./env";
export function allowed(
  e: Pick<Config, "ADMIN_EMAIL" | "ADMIN_GOOGLE_SUB">,
  p: { provider?: unknown; email?: unknown; verified?: unknown; sub?: unknown },
) {
  return (
    p.provider === "google" &&
    p.verified === true &&
    typeof p.sub === "string" &&
    !!p.sub &&
    typeof p.email === "string" &&
    p.email.toLowerCase() === e.ADMIN_EMAIL.toLowerCase() &&
    (!e.ADMIN_GOOGLE_SUB || p.sub === e.ADMIN_GOOGLE_SUB)
  );
}
