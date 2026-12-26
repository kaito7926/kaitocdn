import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import type { Config } from "./env";
import type { Store } from "./store";
export function store(e: Config, scope: "PUBLIC" | "STAGING"): Store {
  const Bucket = e[`R2_${scope}_BUCKET`];
  const s = new S3Client({
    region: "auto",
    endpoint: "https://" + e.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com",
    credentials: {
      accessKeyId: e[`R2_${scope}_ACCESS_KEY_ID`],
      secretAccessKey: e[`R2_${scope}_SECRET_ACCESS_KEY`],
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    maxAttempts: 2,
  });
  const opts = () => ({ abortSignal: AbortSignal.timeout(20000) });
  return {
    async list(cursor, Prefix) {
      const r = await s.send(
        new ListObjectsV2Command({
          Bucket,
          ContinuationToken: cursor,
          Prefix,
          MaxKeys: Prefix ? 50 : 1000,
        }),
        opts(),
      );
      if (r.IsTruncated && !r.NextContinuationToken) throw Error();
      return {
        items: (r.Contents ?? []).map((x) => {
          if (!x.Key || x.Size == null || !x.LastModified) throw Error();
          return {
            key: x.Key,
            bytes: x.Size,
            modified: x.LastModified.toISOString(),
          };
        }),
        cursor: r.NextContinuationToken,
      };
    },
    async read(Key, size) {
      const ctrl = new AbortController();
      try {
        const r = await s.send(
          new GetObjectCommand({ Bucket, Key, Range: "bytes=0-" + size }),
          {
            abortSignal: AbortSignal.any([
              ctrl.signal,
              AbortSignal.timeout(25000),
            ]),
          },
        );
        if (!r.Body || r.ContentLength !== size) throw Error();
        const data = Buffer.alloc(size);
        let n = 0;
        for await (const chunk of r.Body as AsyncIterable<Uint8Array>) {
          if (n + chunk.length > size) throw Error();
          data.set(chunk, n);
          n += chunk.length;
        }
        if (n !== size) throw Error();
        return data;
      } finally {
        ctrl.abort();
      }
    },
    async head(Key) {
      try {
        const r = await s.send(new HeadObjectCommand({ Bucket, Key }), opts());
        return {
          name: r.Metadata?.name ?? "",
          type: r.ContentType ?? "",
          sha256: r.Metadata?.sha256 ?? "",
          bytes: r.ContentLength!,
        };
      } catch (error) {
        if ((error as Error).name === "NotFound") return null;
        throw error;
      }
    },
    async create(Key, Body, m) {
      try {
        await s.send(
          new PutObjectCommand({
            Bucket,
            Key,
            Body,
            IfNoneMatch: "*",
            Metadata: { name: m.name, sha256: m.sha256 },
            ContentLength: Body.length,
            ContentType: m.type,
            ContentDisposition: "inline",
            CacheControl:
              scope === "PUBLIC"
                ? "public, max-age=3600, s-maxage=2592000, no-transform"
                : "private, no-store",
          }),
          opts(),
        );
        return true;
      } catch (err) {
        if ((err as Error).name === "PreconditionFailed") return false;
        throw err;
      }
    },
    async remove(Key) {
      await s.send(new DeleteObjectCommand({ Bucket, Key }), opts());
    },
  };
}
