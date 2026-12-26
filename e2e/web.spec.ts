import { test, expect, type BrowserContext } from "@playwright/test";
import sharp from "sharp";
async function login(context: BrowserContext, email = "owner@example.org") {
  const { encode } = await import("next-auth/jwt");
  const name = "authjs.session-token";
  const value = await encode({
    secret: process.env.KAITO_TEST_SECRET!,
    salt: name,
    token: { email, verified: true, provider: "google", sub: "1" },
  });
  await context.addCookies([
    {
      name,
      value,
      url: "http://localhost:3000",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
test("private pages and APIs require owner", async ({ page, context }) => {
  await page.goto("/dashboard");
  await expect(page.getByText("Continue with Google")).toBeVisible();
  for (const [method, path] of [
    ["GET", "images"],
    ["GET", "stats"],
    ["POST", "uploads/init"],
    ["POST", "uploads/finalize"],
    ["DELETE", "images"],
  ]) {
    const r = await page.request.fetch("/api/" + path, { method });
    expect(r.status()).toBe(401);
  }
  await login(context, "other@example.org");
  expect((await page.request.get("/api/images")).status()).toBe(401);
});
test("reject cross-origin writes", async ({ context, page }) => {
  await login(context);
  const r = await page.request.post("/api/uploads/init", {
    headers: { Origin: "https://other.example", "X-Kaito": "1" },
    data: {},
  });
  expect(r.status()).toBe(403);
});
test("mobile owner queue sends raw bytes and shows direct gallery", async ({
  context,
  page,
}) => {
  await login(context);
  await page.setViewportSize({ width: 375, height: 812 });
  const b = await sharp({
    create: { width: 3, height: 3, channels: 3, background: "teal" },
  })
    .png()
    .toBuffer();
  const key = "images/" + "a".repeat(64) + ".png";
  const item = {
    key,
    url: "https://cdn.kaitovu.id.vn/" + key,
    bytes: b.length,
    modified: new Date().toISOString(),
  };
  let published = false,
    raw = false;
  await page.route("**/api/stats", (r) =>
    r.fulfill({
      json: { bytes: 0, count: 0, staging: 0, limit: 9e9, level: "ok" },
    }),
  );
  await page.route("**/api/images*", (r) =>
    r.fulfill({
      json: r.request().url().includes("?")
        ? { name: "photo.png", sha256: "a".repeat(64) }
        : { items: published ? [item] : [] },
    }),
  );
  await page.route(item.url, (r) =>
    r.fulfill({ body: b, contentType: "image/png" }),
  );
  await page.route("**/api/uploads/init", (r) =>
    r.fulfill({
      json: { gateway: "http://localhost:8787/upload", grant: "test" },
    }),
  );
  await page.route("http://localhost:8787/upload", (r) => {
    if (r.request().method() === "PUT")
      raw = r.request().postDataBuffer()?.equals(b) ?? false;
    return r.fulfill({
      status: 201,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:3000",
        "Access-Control-Allow-Headers": "authorization,content-type",
        "Access-Control-Allow-Methods": "PUT",
      },
    });
  });
  await page.route("**/api/uploads/finalize", (r) => {
    published = true;
    return r.fulfill({ json: item });
  });
  await page.goto("/dashboard");
  await expect(page.getByText("Choose images")).toBeEnabled();
  await page
    .locator("input[type=file]")
    .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: b });
  const img = page.getByAltText(/Details for/);
  await expect(img).toHaveAttribute("src", item.url);
  expect(raw).toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await img.click();
  await expect(page.getByText("Copy Markdown")).toBeVisible();
});
