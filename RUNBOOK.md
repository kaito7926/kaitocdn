# Operator runbook

## Provision after approval

1. Confirm the account for the active kaitovu.id.vn zone, Workers Free, Vercel Hobby, and the owner's R2 decision. Never switch plans. Check bucket list, DNS and projects before writing. Use separate kaitocdn-dev-staging and kaitocdn-dev-public for development. Production: kaitocdn-staging and kaitocdn-public. Standard only. Disable r2.dev for all buckets. Staging has no public domains, no browser CORS and a one-day all-object deletion rule (including done/ receipts). No expiry for published objects.
2. Create Object Read & Write S3 credentials scoped to each matching bucket. Never issue admin credentials. Fill the example variables via protected stores. R2_ACCOUNT_ID is the account identifier, not the zone. The Worker has only a staging binding; upload the matching grant secret with npx wrangler secret put UPLOAD_GRANT_SECRET (add --env production for production). Check the target before every command. Never pass secret values as arguments. Login using npx wrangler login and vercel login if needed. Use separate random secrets per environment. Do not record headers or grants.
3. Deploy the disabled dev gateway first, configure its secret, then enable via the matching Wrangler vars and deploy. Set UPLOAD_GATEWAY_URL to its exact HTTPS workers.dev /upload URL. For dev use localhost:3000 as configured. Configure Google web OAuth with openid/email/profile and the authorized test user, only http://localhost:3000/api/auth/callback/google for local and https://upload.kaitovu.id.vn/api/auth/callback/google for production. Pin ADMIN_GOOGLE_SUB after verifying the first login. Keep the client secret server-only.
4. After production and DNS approval, repeat for the production buckets and npx wrangler deploy --env production. Set production APP_ORIGIN=https://upload.kaitovu.id.vn, CDN_BASE_URL=https://cdn.kaitovu.id.vn and production bucket names. Use vercel env add NAME production interactively. Ensure the selected personal Hobby project is kaitocdn. Use an isolated Hobby test project for previews if first deploy would select production. Keep preview secrets absent. Stage with vercel deploy --prod --skip-domain and promote only the checked deployment. No preview callback.
5. Attach cdn.kaitovu.id.vn via public R2 custom domain only. On that bucket allow GET/HEAD CORS solely from the dashboard origin for downloads; expose ETag and Content-Length. Scope cache eligibility and nosniff to that host and /images/ only. Honor origin Cache-Control, no Polish or resizing. Add upload.kaitovu.id.vn to the Vercel project; use the exact returned DNS-only CNAME and any required verification TXT. Do not change any other records.

## Opt-in dev storage smoke (PowerShell)

Set dev bucket credentials in .env.local and the dev R2_ACCOUNT_ID and UPLOAD_GRANT_SECRET in .env.development.local. The latter wins. With owner approval for test writes:

```powershell
$env:KAITO_R2_SMOKE = '1'
try {
  npx vitest run smoke
} finally {
  Remove-Item Env:KAITO_R2_SMOKE
}
```

This creates a random 16×16 image twice, verifies dedupe and byte equality and removes its own objects. Set KAITO_LARGE=1 to use a random 2560×2710 PNG near the 20 MiB limit instead. For deployed dev ingress also set KAITO_DEV_GATEWAY=1 and the matching dev Worker URL before running. This standalone test explicitly enables its own service instance and does not switch the deployed app on.

## Release checks

Verify certificates and DNS. Test Google owner and different account, host-only Secure HttpOnly SameSite cookie and no CDN session cookie. Test disabled flag, unsupported images, duplicate, refresh, near-limit originals, expiry, CORS and replay. Review Workers CPU for actual transfers on Free; stop on limit failures. Compare a disposable original with its anonymous CDN response:

```powershell
curl.exe -fsS -D headers.txt -o received.bin $imageUrl
Get-FileHash -Algorithm SHA256 $originalPath,received.bin
curl.exe -fsSI $imageUrl
```

Check type, length, no transformations, cache MISS then HIT where applicable, blog embed and no /_next/image. Delete only disposable objects, verify origin 404, purge exact URL via scoped token or Cloudflare Caching → Custom Purge. Confirm subsequent anonymous 404. Verify staging inaccessible, receipt lifecycle and public retention. Record evidence without credentials.

## Costs, recovery and backup

Check [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [Vercel usage](https://vercel.com/docs/limits) before release. Review R2 storage, Class A/B and Worker CPU daily during rollout; configure available usage/budget notifications. Public cache misses and other buckets count. Alerts do not cap charges. Combined 7/8 GB warnings and 9 GB ceiling are estimates, not atomic; two concurrent requests may race. Usage lookup stops after 100 pages per bucket and fails closed. An interrupted publish before receipt creation can require manual reconciliation. Disable uploads in both environments during incidents; rotate grant secrets, inspect metrics and restore the last verified deployment via Vercel rollback and Wrangler rollback. Never automatically delete originals or disable blog access.

Configure rclone remote kaitobackup with the private S3 endpoint and separate read-only credentials. Use a new local snapshot folder; preserve metadata where supported. Avoid destructive sync.

```powershell
rclone copy kaitobackup:kaitocdn-public/images .\snapshot\images --metadata
Get-ChildItem .\snapshot\images -File | ForEach-Object {
  $digest = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($digest -ne $_.BaseName) { throw "Checksum mismatch: $($_.Name)" }
  "$digest  images/$($_.Name)"
} | Set-Content .\snapshot\SHA256SUMS
```

Restore under identical images/ keys, MIME and caching headers. Verify hashes and TLS before an approved DNS change.
