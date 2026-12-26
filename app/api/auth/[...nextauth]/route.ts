import { handlers } from "../../../../auth";
import { config } from "../../../../lib/env";
import type { NextRequest } from "next/server";
function handle(req: NextRequest) {
  const e = config();
  if (!e || req.headers.get("host") !== new URL(e.APP_ORIGIN).host)
    return new Response("Login unavailable", { status: 503 });
  if (req.method === "POST" && req.headers.get("origin") !== e.APP_ORIGIN)
    return new Response(null, { status: 403 });
  return req.method === "GET" ? handlers.GET(req) : handlers.POST(req);
}
export { handle as GET, handle as POST };
