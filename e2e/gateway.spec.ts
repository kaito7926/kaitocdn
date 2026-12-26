import { test, expect } from "@playwright/test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { sign } from "../lib/grant";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";

test("Chrome supplies the required length and CORS preflight to workerd", async ({
  page,
}) => {
  const secret = randomBytes(32).toString("hex"),
    id = randomUUID(),
    key = "incoming/" + id;
  const origin = "http://localhost:3000";
  const data = await sharp({
    create: { width: 23, height: 15, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  const grant = await sign(
    {
      iss: origin,
      aud: "kaitocdn",
      method: "PUT",
      owner: "local",
      id,
      key,
      size: data.length,
      type: "image/png",
      exp: Math.floor(Date.now() / 1000) + 120,
      name: "sample.png",
    },
    secret,
  );
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      port: 8787,
      ip: "127.0.0.1",
      modules: true,
      scriptPath: "dist/index.js",
      compatibilityDate: "2026-12-17",
      r2Buckets: ["STAGING_BUCKET"],
      bindings: {
        APP_ORIGIN: origin,
        UPLOADS_ENABLED: "true",
        MAX_FILE_BYTES: "20971520",
        UPLOAD_GRANT_SECRET: secret,
      },
    }),
  );
  try {
    await mf.ready;
    await page.goto("/login");
    const result = await page.evaluate(
      async ({ bytes, grant }) => {
        const file = new File([new Uint8Array(bytes)], "sample.png", {
          type: "image/png",
        });
        const res = await fetch("http://localhost:8787/upload", {
          method: "PUT",
          headers: { Authorization: "Bearer " + grant },
          body: file,
        });
        return res.status;
      },
      { bytes: Array.from(data), grant },
    );
    expect(result).toBe(201);
    const obj = await (await mf.getR2Bucket("STAGING_BUCKET")).get(key);
    expect(Buffer.from(await obj!.arrayBuffer()).equals(data)).toBe(true);
  } finally {
    await mf.dispose();
  }
});
