// Explicit opt-in only. Never included by "npm test" or CI.
import { it, expect } from "vitest";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import sharp from "sharp";
import { store } from "../lib/s3";
import { service } from "../lib/service";
import type { Config } from "../lib/env";

it.runIf(process.env.KAITO_R2_SMOKE === "1")(
  "disposable Standard R2 roundtrip on private dev buckets",
  async () => {
    const vars = {
      ...parseEnv(readFileSync(".env.local", "utf8")),
      ...parseEnv(readFileSync(".env.development.local", "utf8")),
    };
    if (
      vars.R2_PUBLIC_BUCKET !== "kaitocdn-dev-public" ||
      vars.R2_STAGING_BUCKET !== "kaitocdn-dev-staging" ||
      ![
        "R2_PUBLIC_ACCESS_KEY_ID",
        "R2_PUBLIC_SECRET_ACCESS_KEY",
        "R2_STAGING_ACCESS_KEY_ID",
        "R2_STAGING_SECRET_ACCESS_KEY",
        "UPLOAD_GRANT_SECRET",
      ].every((k) => !!vars[k]) ||
      !/^[a-f0-9]{32}$/.test(vars.R2_ACCOUNT_ID ?? "")
    )
      throw Error("Missing dev-only credentials");
    const e = {
      ...vars,
      APP_ORIGIN: "http://localhost:3000",
      UPLOADS_ENABLED: "true",
      MAX_FILE_BYTES: 20971520,
      SOFT_STORAGE_LIMIT_BYTES: 9e9,
      CDN_BASE_URL: "https://example.invalid",
      CLOUDFLARE_CACHE_PURGE_TOKEN: "",
    } as Config;
    const a = store(e, "STAGING"),
      p = store(e, "PUBLIC"),
      s = service(e, "smoke", a, p);
    const b = await sharp(randomBytes(768), {
      raw: { width: 16, height: 16, channels: 3 },
    })
      .png()
      .toBuffer();
    const sha256 = createHash("sha256").update(b).digest("hex");
    const key = "images/" + sha256 + ".png";
    let created = false;
    const own: string[] = [];
    try {
      if (await p.head(key)) throw Error("Unexpected preexisting object");
      for (const duplicate of [false, true]) {
        const { grant, id, gateway } = await s.init({
          name: "smoke.png",
          size: b.length,
          type: "image/png",
        });
        const k = "incoming/" + id;
        own.push(k, "done/" + id);
        if (process.env.KAITO_DEV_GATEWAY === "1") {
          if (
            !/^https:\/\/kaitocdn-dev\.[a-z0-9-]+\.workers\.dev\/upload$/.test(
              gateway,
            )
          )
            throw Error("Expected dev Worker");
          const r = await fetch(gateway, {
            method: "PUT",
            headers: {
              Origin: e.APP_ORIGIN,
              Authorization: "Bearer " + grant,
              "Content-Type": "image/png",
            },
            body: new Uint8Array(b),
            redirect: "error",
            signal: AbortSignal.timeout(20000),
          });
          expect(r.status).toBe(201);
        } else {
          expect(
            await a.create(k, b, {
              sha256,
              type: "image/png",
              name: "smoke.png",
            }),
          ).toBe(true);
        }
        const result = await s.finalize(grant);
        if (!result.duplicate && result.key === key) created = true;
        expect(result.duplicate).toBe(duplicate);
        expect(result.key).toBe(key);
        expect(await a.head(k)).toBeNull();
        expect((await p.read(key, b.length)).equals(b)).toBe(true);
      }
    } catch {
      throw Error(
        "Dev R2 smoke failed; inspect dev bucket settings and credentials privately",
      );
    } finally {
      if (created) await p.remove(key);
      for (const k of own) await a.remove(k);
    }
    expect(await p.head(key)).toBeNull();
  },
  120000,
);
