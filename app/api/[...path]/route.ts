import { owner } from "../../../auth";
import { store } from "../../../lib/s3";
import { Problem, service } from "../../../lib/service";
import { z } from "zod";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
async function handle(req: Request) {
  const json = (data: unknown, status = 200) =>
    Response.json(data, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  try {
    const id = await owner();
    if (!id) return json({ error: "Sign in required" }, 401);
    const { e, user } = id;
    const s = service(e, user.id!, store(e, "STAGING"), store(e, "PUBLIC"));
    const { pathname, searchParams: q } = new URL(req.url);
    if (req.method === "GET") {
      if (pathname === "/api/stats") return json(await s.stats());
      if (pathname === "/api/images")
        return json(
          q.has("key")
            ? await s.detail(q.get("key")!)
            : await s.list(
                z
                  .string()
                  .max(2048)
                  .optional()
                  .parse(q.get("cursor") ?? undefined),
              ),
        );
    } else {
      if (
        req.headers.get("origin") !== e.APP_ORIGIN ||
        req.headers.get("x-kaito") !== "1" ||
        req.headers.get("content-type") !== "application/json"
      )
        return json({ error: "Invalid origin or headers" }, 403);
      const length = Number(req.headers.get("content-length"));
      if (
        !Number.isInteger(length) ||
        length < 1 ||
        length > 4096 ||
        req.headers.has("transfer-encoding")
      )
        return json({ error: "Expected small JSON body" }, 413);
      const data = await req.json();
      if (req.method === "POST" && pathname === "/api/uploads/init")
        return json(await s.init(data));
      if (req.method === "POST" && pathname === "/api/uploads/finalize")
        return json(
          await s.finalize(
            z
              .object({ grant: z.string().max(2048) })
              .strict()
              .parse(data).grant,
          ),
        );
      if (req.method === "DELETE" && pathname === "/api/images")
        return json(
          await s.remove(
            z.object({ key: z.string() }).strict().parse(data).key,
          ),
        );
    }
    return json({ error: "Not found" }, 404);
  } catch (err) {
    if (err instanceof Problem) return json({ error: err.message }, err.status);
    if (err instanceof z.ZodError || err instanceof SyntaxError)
      return json({ error: "Invalid input" }, 400);
    return json({ error: "Storage unavailable. Retry later." }, 503);
  }
}
export { handle as GET, handle as POST, handle as DELETE };
