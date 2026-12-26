import { z } from "zod";
const value = z.string().min(1);
const schema = z.object({
  AUTH_SECRET: z.string().min(32),
  AUTH_GOOGLE_ID: value,
  AUTH_GOOGLE_SECRET: value,
  ADMIN_EMAIL: z.email(),
  ADMIN_GOOGLE_SUB: z.string().optional(),
  APP_ORIGIN: z.url(),
  CDN_BASE_URL: z.url(),
  UPLOAD_GATEWAY_URL: z.url(),
  R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/),
  R2_PUBLIC_BUCKET: value,
  R2_STAGING_BUCKET: value,
  R2_PUBLIC_ACCESS_KEY_ID: value,
  R2_PUBLIC_SECRET_ACCESS_KEY: value,
  R2_STAGING_ACCESS_KEY_ID: value,
  R2_STAGING_SECRET_ACCESS_KEY: value,
  UPLOAD_GRANT_SECRET: z.string().min(32),
  MAX_FILE_BYTES: z.coerce.number().int().positive().max(20971520),
  SOFT_STORAGE_LIMIT_BYTES: z.coerce.number().int().positive().max(9e9),
  UPLOADS_ENABLED: z.enum(["true", "false"]),
  CLOUDFLARE_ZONE_ID: z.string().optional(),
  CLOUDFLARE_CACHE_PURGE_TOKEN: z.string().optional(),
});
export type Config = z.infer<typeof schema>;
export function config() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success || process.env.VERCEL_ENV === "preview") return null;
  const e = parsed.data;
  const prod = e.APP_ORIGIN === "https://upload.kaitovu.id.vn";
  if (
    e.AUTH_SECRET === e.UPLOAD_GRANT_SECRET ||
    e.R2_PUBLIC_BUCKET === e.R2_STAGING_BUCKET ||
    !/^https:\/\/[\w.-]+$/.test(e.CDN_BASE_URL) ||
    !/^(https:\/\/[\w.-]+\.workers\.dev|http:\/\/localhost:8787)\/upload$/.test(
      e.UPLOAD_GATEWAY_URL,
    )
  )
    return null;
  if (prod)
    return e.CDN_BASE_URL === "https://cdn.kaitovu.id.vn" &&
      e.UPLOAD_GATEWAY_URL.startsWith("https:") &&
      e.R2_PUBLIC_BUCKET === "kaitocdn-public" &&
      e.R2_STAGING_BUCKET === "kaitocdn-staging" &&
      process.env.VERCEL_ENV === "production"
      ? e
      : null;
  return e.APP_ORIGIN === "http://localhost:3000" &&
    !process.env.VERCEL_ENV &&
    [e.R2_PUBLIC_BUCKET, e.R2_STAGING_BUCKET].every((x) =>
      x.startsWith("kaitocdn-dev-"),
    )
    ? e
    : null;
}
