# KaitoCDN

Owner-only original image publishing. Next.js on Vercel Hobby, a Workers Free ingress endpoint, and two R2 Standard buckets. No database or image proxy. See [architecture](ARCHITECTURE.md) and [operations](RUNBOOK.md).

**Deployment targets, not a live status report:** https://upload.kaitovu.id.vn and https://cdn.kaitovu.id.vn/images/{sha256}.{jpg|png|webp}.

## Native Windows

Use Node 22.24.0, npm and Chrome. From PowerShell:

```powershell
npm ci
npm run lint
npm run typecheck
npm test
npm run build
npm run e2e
```

Run tests in this order: pretest bundles the Worker to dist for Miniflare. Chrome tests require ports 3000 and 8787 free. They start Next with disposable values, mint local session cookies using Auth.js, intercept gallery responses and independently send a real browser File to workerd. No live OAuth, S3 or CDN is needed for CI. Do not put production credentials on this machine for local development.

For interactive dev, copy .env.example to .env.local only if absent. Configure isolated Google and dev storage per runbook. Generate independent random 32-byte or longer secrets with a password manager. Set .dev.vars with the same dev UPLOAD_GRANT_SECRET as the dev app. Run npm run dev and npx wrangler dev --local --var UPLOADS_ENABLED:true in separate terminals. Local simulated R2 is **not** the remote S3 endpoint: use the isolated deployed dev Worker URL and matching dev buckets for full manual uploads. Preview OAuth is disabled. Missing configuration blocks access by design.

## Publication

Only static JPEG, PNG and WebP, at most 20 MiB and 32 million pixels. Extension, declared type and decoder must agree. Image data including GPS, EXIF and screenshots becomes public. Grant expiry is two minutes. After an uncertain result refresh the gallery before starting another upload. Retrying the same completed grant verifies the original object; deletion cannot recall third-party copies.

## Verification record

Local Windows: production build, strict TypeScript (app and Worker), lint, seven Vitest tests and four Playwright tests passed. Generated PNG over 20,700,000 bytes passed the local Worker and in-memory publication comparison. Review GitHub Actions for CI status. Dev R2 direct S3 and deployed Worker smoke passed for duplicate/cleanup and original-byte equality, including a near-limit PNG through the Worker. Real owner/denied OAuth, production CDN roundtrip, cache, purge and DNS/TLS require separate live evidence before release.
