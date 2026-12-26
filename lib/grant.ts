export const formats = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
export type Mime = keyof typeof formats;
export type Grant = {
  iss: string;
  aud: "kaitocdn";
  method: "PUT";
  owner: string;
  id: string;
  key: string;
  size: number;
  type: Mime;
  exp: number;
  name: string;
};
const bytes = new TextEncoder();
function key(secret: string) {
  if (!secret || secret.length < 32) throw Error();
  return crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export async function sign(g: Grant, secret: string) {
  const payload = btoa(JSON.stringify(g));
  const sig = await crypto.subtle.sign(
    "HMAC",
    await key(secret),
    bytes.encode(payload),
  );
  return payload + "." + btoa(String.fromCharCode(...new Uint8Array(sig)));
}
export async function verify(
  token: string,
  secret: string,
  origin: string,
  cap: number,
) {
  try {
    if (token.length > 2048) return null;
    const [payload, sig, ...rest] = token.split(".");
    if (
      rest.length ||
      !sig ||
      btoa(atob(sig)) !== sig ||
      !(await crypto.subtle.verify(
        "HMAC",
        await key(secret),
        Uint8Array.from(atob(sig), (c) => c.charCodeAt(0)),
        bytes.encode(payload),
      ))
    )
      return null;
    const g: Grant = JSON.parse(atob(payload));
    if (
      g.iss === origin &&
      g.aud === "kaitocdn" &&
      g.method === "PUT" &&
      /^[a-f0-9-]{36}$/.test(g.id) &&
      g.key === "incoming/" + g.id &&
      Object.hasOwn(formats, g.type) &&
      Number.isSafeInteger(g.size) &&
      g.size > 0 &&
      g.size <= cap &&
      cap <= 20971520 &&
      g.exp > Date.now() / 1000 &&
      g.exp <= Date.now() / 1000 + 125 &&
      g.owner
    )
      return g;
  } catch {}
  return null;
}
