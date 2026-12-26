import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { formats, sign, verify, type Grant } from "./grant";
import type { Store } from "./store";
import type { Config } from "./env";
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export const canonical = /^images\/[0-9a-f]{64}\.(jpg|png|webp)$/;
const hash = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
export function level(n: number, limit: number) {
  return n >= limit
    ? "full"
    : n >= 8e9
      ? "critical"
      : n >= 7e9
        ? "warning"
        : "ok";
}
async function total(s: Store) {
  let bytes = 0,
    count = 0,
    cursor: string | undefined;
  for (let i = 0; i < 100; i++) {
    const page = await s.list(cursor);
    for (const item of page.items) {
      bytes += item.bytes;
      count++;
    }
    cursor = page.cursor;
    if (!cursor && Number.isSafeInteger(bytes)) return { bytes, count };
  }
  throw new Problem("Usage unavailable", 503);
}
async function validate(data: Buffer, g: Grant) {
  if (data.length !== g.size) throw Error();
  const image = sharp(data, {
    failOn: "warning",
    limitInputPixels: 32000000,
    animated: true,
  });
  const m = await image.metadata();
  if (
    !["png", "jpeg", "webp"].includes(m.format) ||
    "image/" + m.format !== g.type ||
    (m.pages ?? 1) !== 1 ||
    m.width * m.height > 32000000
  )
    throw Error();
  if (m.format === "png") {
    let p = 8,
      end = false;
    while (p + 12 <= data.length) {
      const t = data.toString("ascii", p + 4, p + 8);
      if (t === "acTL") throw Error();
      p += 12 + data.readUInt32BE(p);
      if (t === "IEND") {
        end = true;
        break;
      }
    }
    if (!end || p !== data.length) throw Error();
  }
  if (m.format === "jpeg" && data.readUInt16BE(data.length - 2) !== 0xffd9)
    throw Error();
  if (
    m.format === "webp" &&
    (data.readUInt32LE(4) + 8 !== data.length ||
      (data.toString("ascii", 12, 16) === "VP8X" && data[20] & 2))
  )
    throw Error();
  await image.raw().toBuffer();
}
export function service(e: Config, sub: string, stage: Store, pub: Store) {
  const owner = hash(sub),
    limit = e.SOFT_STORAGE_LIMIT_BYTES;
  async function stats() {
    const [a, b] = await Promise.all([total(pub), total(stage)]);
    return {
      ...a,
      staging: b.bytes,
      limit,
      level: level(a.bytes + b.bytes, limit),
    };
  }
  async function check(extra: number) {
    if (e.UPLOADS_ENABLED !== "true") throw new Problem("Uploads paused", 503);
    const a = await stats();
    if (a.bytes + a.staging + extra > limit)
      throw new Problem("Storage ceiling reached", 409);
  }
  return {
    stats,
    async init(input: unknown) {
      const { name, size, type } = z
        .object({
          name: z.string().min(1).max(255),
          size: z.number().int().positive().max(e.MAX_FILE_BYTES),
          type: z.enum(["image/jpeg", "image/png", "image/webp"]),
        })
        .strict()
        .parse(input);
      const ext = name.split(".").pop()?.toLowerCase();
      if (
        !name.includes(".") ||
        !(ext === formats[type] || (type === "image/jpeg" && ext === "jpeg"))
      )
        throw new Problem("Check file extension");
      await check(size * 2);
      const id = randomUUID();
      const grant = await sign(
        {
          iss: e.APP_ORIGIN,
          aud: "kaitocdn",
          method: "PUT",
          id,
          key: "incoming/" + id,
          owner,
          size,
          type,
          exp: Math.floor(Date.now() / 1000) + 120,
          name: name
            .replace(/[^a-zA-Z0-9_. -]/g, "_")
            .trim()
            .slice(-120),
        },
        e.UPLOAD_GRANT_SECRET,
      );
      return { grant, id, gateway: e.UPLOAD_GATEWAY_URL };
    },
    async finalize(token: string) {
      if (e.UPLOADS_ENABLED !== "true")
        throw new Problem("Uploads paused", 503);
      const g = await verify(
        token,
        e.UPLOAD_GRANT_SECRET,
        e.APP_ORIGIN,
        e.MAX_FILE_BYTES,
      );
      if (!g || g.owner !== owner)
        throw new Problem("Grant invalid or expired", 403);
      const receipt = "done/" + g.id;
      const done = await stage.head(receipt);
      let sha256 = done?.sha256,
        duplicate = true;
      let data: Buffer | undefined;
      if (!done) {
        await check(g.size);
        data = await stage.read(g.key, g.size);
        try {
          await validate(data, g);
        } catch {
          await stage.remove(g.key);
          throw new Problem("Invalid, animated or oversized image");
        }
        sha256 = hash(data);
      }
      if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) throw Error();
      const key = "images/" + sha256 + "." + formats[g.type];
      const meta = { sha256, type: g.type, name: g.name };
      if (data) duplicate = !(await pub.create(key, data, meta));
      if (duplicate) {
        const existing = await pub.head(key);
        if (
          !existing ||
          existing.bytes !== g.size ||
          existing.type !== g.type ||
          existing.sha256 !== sha256 ||
          hash(await pub.read(key, g.size)) !== sha256
        )
          throw new Problem("Published object missing or inconsistent", 409);
      }
      if (!done) await stage.create(receipt, Buffer.alloc(0), meta);
      await stage.remove(g.key);
      const url = e.CDN_BASE_URL + "/" + key;
      return {
        key,
        url,
        markdown: "![" + g.name + "](" + url + ")",
        bytes: g.size,
        contentType: g.type,
        sha256,
        duplicate,
      };
    },
    async list(cursor?: string) {
      const p = await pub.list(cursor, "images/");
      return {
        cursor: p.cursor,
        items: p.items
          .filter((i) => canonical.test(i.key))
          .map((i) => ({ ...i, url: e.CDN_BASE_URL + "/" + i.key })),
      };
    },
    async detail(key: string) {
      if (!canonical.test(key)) throw new Problem("Invalid key");
      return pub.head(key);
    },
    async remove(key: string) {
      if (!canonical.test(key)) throw new Problem("Invalid key");
      await pub.remove(key);
      const url = e.CDN_BASE_URL + "/" + key;
      if (e.CLOUDFLARE_CACHE_PURGE_TOKEN && e.CLOUDFLARE_ZONE_ID) {
        try {
          const r = await fetch(
            "https://api.cloudflare.com/client/v4/zones/" +
              e.CLOUDFLARE_ZONE_ID +
              "/purge_cache",
            {
              method: "POST",
              headers: {
                Authorization: "Bearer " + e.CLOUDFLARE_CACHE_PURGE_TOKEN,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ files: [url] }),
              signal: AbortSignal.timeout(5000),
            },
          );
          if (r.ok && (await r.json()).success) return { purged: true };
        } catch {}
      }
      return {
        purged: false,
        warning:
          "Deleted at origin. In Cloudflare → Caching → Custom Purge, purge exactly " +
          url,
      };
    },
  };
}
