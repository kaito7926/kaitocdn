import { defineConfig } from "@playwright/test";
import { randomBytes } from "node:crypto";
const random = () => randomBytes(32).toString("hex");
const baseURL = "http://localhost:3000";
process.env.KAITO_TEST_SECRET ??= random();
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 45000,
  use: { baseURL, channel: process.env.CI ? "chromium" : "chrome" },
  webServer: {
    command:
      '"' +
      process.execPath +
      '" node_modules/next/dist/bin/next start -H localhost -p 3000',
    url: baseURL + "/login",
    reuseExistingServer: false,
    timeout: 90000,
    env: {
      AUTH_SECRET: process.env.KAITO_TEST_SECRET,
      AUTH_GOOGLE_ID: random(),
      AUTH_GOOGLE_SECRET: random(),
      ADMIN_EMAIL: "owner@example.org",
      ADMIN_GOOGLE_SUB: "1",
      APP_ORIGIN: baseURL,
      R2_ACCOUNT_ID: "0".repeat(32),
      R2_PUBLIC_BUCKET: "kaitocdn-dev-public",
      R2_STAGING_BUCKET: "kaitocdn-dev-staging",
      R2_PUBLIC_ACCESS_KEY_ID: random(),
      R2_PUBLIC_SECRET_ACCESS_KEY: random(),
      R2_STAGING_ACCESS_KEY_ID: random(),
      R2_STAGING_SECRET_ACCESS_KEY: random(),
      CDN_BASE_URL: "https://cdn.example.org",
      UPLOAD_GATEWAY_URL: "http://localhost:8787/upload",
      UPLOAD_GRANT_SECRET: random(),
      MAX_FILE_BYTES: "20971520",
      SOFT_STORAGE_LIMIT_BYTES: "9000000000",
      UPLOADS_ENABLED: "true",
    },
  },
});
