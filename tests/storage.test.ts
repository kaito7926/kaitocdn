import { it, expect } from "vitest";
import { randomBytes, createHash } from "node:crypto";
import sharp from "sharp";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { service, level } from "../lib/service";
import type { Store, Meta } from "../lib/store";
import type { Config } from "../lib/env";
import { sign, verify } from "../lib/grant";
function memory() {
  const objects = new Map<string, { data: Buffer; m: Meta }>();
  const s: Store = {
    async list(cursor) {
      const start = Number(cursor || 0);
      return {
        items: [...objects]
          .slice(start, start + 50)
          .map(([key, v]) => ({ key, bytes: v.data.length, modified: "" })),
        cursor: objects.size > start + 50 ? String(start + 50) : undefined,
      };
    },
    async create(k, data, m) {
      if (objects.has(k)) return false;
      objects.set(k, { data, m });
      return true;
    },
    async read(k) {
      return objects.get(k)!.data;
    },
    async head(k) {
      const v = objects.get(k);
      return v ? { ...v.m, bytes: v.data.length } : null;
    },
    async remove(k) {
      objects.delete(k);
    },
  };
  return s;
}
const e = {
  APP_ORIGIN: "http://localhost:3000",
  UPLOAD_GRANT_SECRET: randomBytes(32).toString("hex"),
  MAX_FILE_BYTES: 20971520,
  SOFT_STORAGE_LIMIT_BYTES: 9e9,
  UPLOADS_ENABLED: "true",
  CDN_BASE_URL: "https://cdn.example.org",
} as Config;
const meta = { name: "a.png", type: "image/png", sha256: "" };
const file = (data: Buffer, ext = "png") => ({
  name: "a." + ext,
  type: "image/" + ext,
  size: data.length,
});
const make = () =>
  sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } });
it.each(["jpeg", "png", "webp"] as const)(
  "keeps %s metadata and bytes, dedupes and respects deletion",
  async (ext) => {
    const b = await make().withMetadata().toFormat(ext).toBuffer();
    const a = memory(),
      p = memory(),
      s = service(e, "1", a, p);
    async function upload() {
      const t = await s.init(file(b, ext));
      await a.create("incoming/" + t.id, b, meta);
      return t.grant;
    }
    const token = await upload(),
      r = await s.finalize(token);
    expect(r.duplicate).toBe(false);
    expect(r.sha256).toBe(createHash("sha256").update(b).digest("hex"));
    expect((await p.read(r.key, b.length)).equals(b)).toBe(true);
    expect((await s.finalize(token)).duplicate).toBe(true);
    expect((await s.finalize(await upload())).url).toBe(r.url);
    await expect(s.remove("../other")).rejects.toThrow();
    expect((await s.remove(r.key)).warning).toContain(r.url);
    await expect(s.finalize(token)).rejects.toThrow();
    expect((await s.stats()).count).toBe(0);
  },
);
it("rejects invalid content before publication", async () => {
  const a = memory(),
    p = memory(),
    s = service(e, "1", a, p);
  const png = await make().png().toBuffer();
  const huge = await sharp({
    create: { width: 8001, height: 4000, channels: 3, background: "black" },
  })
    .png()
    .toBuffer();
  for (const b of [
    Buffer.from("<svg/>"),
    Buffer.from("<html>"),
    png.subarray(0, -8),
    await make().jpeg().toBuffer(),
    huge,
  ]) {
    const t = await s.init(file(b));
    await a.create("incoming/" + t.id, b, meta);
    await expect(s.finalize(t.grant)).rejects.toThrow();
  }
  expect((await s.stats()).count).toBe(0);
  for (const change of [
    { size: e.MAX_FILE_BYTES + 1 },
    { name: "a.jpg" },
    { type: "image/gif" },
  ])
    await expect(s.init({ ...file(png), ...change })).rejects.toThrow();
});
it("paginates and fails closed on quota, outages and disabled uploads", async () => {
  const a = memory(),
    p = memory(),
    s = service(e, "1", a, p);
  for (let i = 0; i < 51; i++)
    await p.create(
      "images/" + String(i).padStart(64, "0") + ".png",
      Buffer.alloc(1),
      meta,
    );
  const page = await s.list();
  expect(page.items).toHaveLength(50);
  expect((await s.list(page.cursor)).items).toHaveLength(1);
  expect([7, 8, 9].map((n) => level(n * 1e9, 9e9))).toEqual([
    "warning",
    "critical",
    "full",
  ]);
  for (const change of [
    { UPLOADS_ENABLED: "false" as const },
    { SOFT_STORAGE_LIMIT_BYTES: 52 },
  ])
    await expect(
      service({ ...e, ...change }, "1", a, p).init(file(Buffer.alloc(1))),
    ).rejects.toThrow();
  a.list = async () => {
    throw Error();
  };
  await expect(s.init(file(Buffer.alloc(1)))).rejects.toThrow();
});
it("runs real Worker with R2, browser-style body, conditional create and invalid grants", async () => {
  const b = await sharp(randomBytes(2560 * 2710 * 3), {
    raw: { width: 2560, height: 2710, channels: 3 },
  })
    .png({ compressionLevel: 0 })
    .toBuffer();
  expect(b.length).toBeGreaterThan(20_700_000);
  const stage = memory(),
    pub = memory(),
    svc = service(e, "1", stage, pub);
  const big = await svc.init(file(b));
  const small = await make().png().toBuffer();
  const { grant, id } = await svc.init(file(small));
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: "dist/index.js",
      compatibilityDate: "2026-12-17",
      r2Buckets: ["STAGING_BUCKET"],
      bindings: { ...e, MAX_FILE_BYTES: String(e.MAX_FILE_BYTES) },
    }),
  );
  try {
    const put = async (token = grant, data = small, origin = e.APP_ORIGIN) =>
      (
        await mf.dispatchFetch("http://localhost/upload", {
          method: "PUT",
          headers: {
            origin,
            authorization: "Bearer " + token,
            "content-type": "image/png",
          },
          body: new Uint8Array(data),
        })
      ).status;
    const g = (await verify(
      grant,
      e.UPLOAD_GRANT_SECRET,
      e.APP_ORIGIN,
      e.MAX_FILE_BYTES,
    ))!;
    expect(await put(grant + "X")).toBe(401);
    expect(await put(await sign({ ...g, exp: 1 }, e.UPLOAD_GRANT_SECRET))).toBe(
      401,
    );
    expect(
      await put(
        await sign({ ...g, size: e.MAX_FILE_BYTES + 1 }, e.UPLOAD_GRANT_SECRET),
      ),
    ).toBe(401);
    expect(await put(grant, small, "https://other.example")).toBe(403);
    expect(await put(grant, small.subarray(1))).toBe(400);
    expect(await put()).toBe(201);
    expect(await put(grant, Buffer.alloc(small.length))).toBe(409);
    const bucket = await mf.getR2Bucket("STAGING_BUCKET");
    expect(
      Buffer.from(
        await (await bucket.get("incoming/" + id))!.arrayBuffer(),
      ).equals(small),
    ).toBe(true);
    expect(await put(big.grant, b)).toBe(201);
    const obj = await (
      await mf.getR2Bucket("STAGING_BUCKET")
    ).get("incoming/" + big.id);
    const received = Buffer.from(await obj!.arrayBuffer());
    expect(received.equals(b)).toBe(true);
    await stage.create("incoming/" + big.id, received, meta);
    const r = await svc.finalize(big.grant);
    expect((await pub.read(r.key, b.length)).equals(b)).toBe(true);
  } finally {
    await mf.dispose();
  }
}, 90000);
