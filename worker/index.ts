import { verify } from "../lib/grant";
interface Env {
  APP_ORIGIN: string;
  STAGING_BUCKET: R2Bucket;
  UPLOADS_ENABLED: string;
  MAX_FILE_BYTES: string;
  UPLOAD_GRANT_SECRET: string;
}
export default {
  async fetch(req: Request, e: Env) {
    const url = new URL(req.url);
    if (
      url.pathname != "/upload" ||
      url.search ||
      !e.APP_ORIGIN ||
      req.headers.get("origin") !== e.APP_ORIGIN
    )
      return new Response(null, { status: 403 });
    const reply = (status: number) =>
      new Response(null, {
        status,
        headers: {
          "Access-Control-Allow-Origin": e.APP_ORIGIN,
          "Access-Control-Allow-Methods": "PUT",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Cache-Control": "no-store",
          Vary: "Origin",
        },
      });
    if (req.method === "OPTIONS") return reply(204);
    if (req.method !== "PUT") return reply(405);
    if (e.UPLOADS_ENABLED !== "true") return reply(503);
    const auth = req.headers.get("authorization");
    const g = auth?.startsWith("Bearer ")
      ? await verify(
          auth.slice(7),
          e.UPLOAD_GRANT_SECRET,
          e.APP_ORIGIN,
          Number(e.MAX_FILE_BYTES),
        )
      : null;
    if (!g) return reply(401);
    if (
      !req.body ||
      req.headers.get("content-length") !== String(g.size) ||
      req.headers.has("transfer-encoding") ||
      req.headers.has("content-encoding") ||
      req.headers.get("content-type") !== g.type
    )
      return reply(400);
    try {
      if (await e.STAGING_BUCKET.head("done/" + g.id)) return reply(409);
      const result = await e.STAGING_BUCKET.put(g.key, req.body, {
        onlyIf: { etagDoesNotMatch: "*" },
        httpMetadata: { contentType: g.type },
      });
      return reply(!result ? 409 : result.size === g.size ? 201 : 400);
    } catch {
      return reply(502);
    }
  },
} satisfies ExportedHandler<Env>;
