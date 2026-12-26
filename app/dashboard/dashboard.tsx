"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import {
  Settings,
  Grid2X2,
  List,
  RefreshCw,
  Link2,
  X,
  Images,
  Download,
  ExternalLink,
  Trash2,
  Globe,
} from "lucide-react";
import Queue, { api } from "./queue";
import { Brand, Button } from "../ui";
type Item = { key: string; url: string; modified: string; bytes: number };
type Stats = {
  count: number;
  bytes: number;
  staging: number;
  limit: number;
  level: string;
};
function size(n: number) {
  return n >= 1e9
    ? (n / 1e9).toFixed(2) + " GB"
    : n >= 1e6
      ? (n / 1e6).toFixed(2) + " MB"
      : n.toLocaleString() + " B";
}
export default function Dashboard({
  email,
  enabled,
  max,
}: {
  email: string;
  enabled: boolean;
  max: number;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<Stats>();
  const [cursor, setCursor] = useState("");
  const [list, setList] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Item>();
  const [name, setName] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const load = useCallback(async (next = "") => {
    const id = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const [p, usage] = await Promise.all([
        api("images" + (next ? "?cursor=" + encodeURIComponent(next) : "")),
        next ? null : api("stats"),
      ]);
      if (id !== generation.current) return;
      setCursor(p.cursor);
      setItems((prev) =>
        [
          ...new Map(
            [...(next ? prev : []), ...p.items].map((i) => [i.key, i]),
          ).values(),
        ].sort((a, b) => b.modified.localeCompare(a.modified)),
      );
      if (usage) setStats(usage);
    } catch {
      if (id === generation.current) {
        setStats(undefined);
        setError("Library or usage unavailable. Refresh to try again.");
      }
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);
  async function copy(s: string) {
    try {
      await navigator.clipboard.writeText(s);
      setNote("Copied to clipboard");
    } catch {
      setNote("Clipboard unavailable. Open the image to copy its address.");
    }
  }
  async function open(i?: Item) {
    setNote("");
    setDetail(i);
    setName("");
    modal.current?.showModal();
    if (i)
      try {
        const m = await api("images?key=" + encodeURIComponent(i.key));
        if (m?.sha256 === i.key.slice(7, 71)) setName(m.name);
      } catch {
        setNote("Metadata unavailable");
      }
  }
  async function remove(i: Item) {
    if (
      !confirm(
        "Delete this image? Blog embeds will break. Cached and downloaded copies may remain.",
      )
    )
      return;
    try {
      const r = await api("images", { key: i.key }, "DELETE");
      modal.current?.close();
      setNote(r.warning || "Deleted and purge requested.");
      void load();
    } catch {
      setNote("Delete failed. Refresh and retry.");
    }
  }
  async function download(i: Item) {
    try {
      const r = await fetch(i.url, { credentials: "omit" });
      if (!r.ok) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = name || i.key.slice(7);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      setNote("Open the image and choose Save image as…");
    }
  }
  const used = stats ? stats.bytes + stats.staging : 0;
  const notice = note && (
    <div className="notice" role="status">
      {note}
      <button aria-label="Dismiss notice" onClick={() => setNote("")}>
        <X size={16} />
      </button>
    </div>
  );
  return (
    <>
      <header>
        <div className="wrap flex justify-between items-center">
          <Brand />
          <button onClick={() => open()}>
            <Settings />
            Settings
          </button>
        </div>
      </header>
      <main className="wrap py-9">
        <div className="flex items-center justify-between">
          <h1>Image library</h1>
          <button
            aria-label="Refresh library"
            disabled={loading}
            onClick={() => load()}
          >
            <RefreshCw />
          </button>
        </div>
        <p className="flex gap-2 my-4">
          <Globe size={18} className="shrink-0" />
          Published images are public. Originals retain EXIF and GPS data. Check
          screenshots for private content before uploading.
        </p>
        <div className="stats panel">
          <div>
            <small>Published</small>
            <h2>{stats?.count ?? "—"} images</h2>
          </div>
          <div>
            <small>Originals</small>
            <h2>{stats ? size(stats.bytes) : "—"}</h2>
          </div>
          <div>
            <small>Combined usage · estimate</small>
            <h2>{stats ? size(used) + " / " + size(stats.limit) : "—"}</h2>
            <progress
              aria-label="Combined storage"
              max={stats?.limit || 1}
              value={used}
            />
          </div>
        </div>
        {stats && stats.level !== "ok" && (
          <p role="alert">
            Storage {stats.level}: {size(used)} including staging. Review
            account usage.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <Queue
          enabled={enabled && !!stats && stats.level !== "full"}
          max={max}
          refresh={() => load()}
          copy={copy}
        />
        {notice}
        <div className="flex items-center justify-between mt-8 mb-4">
          <div>
            <h2>Gallery</h2>
            <small>Newest first among loaded images</small>
          </div>
          <div className="flex">
            <button
              aria-label="Grid"
              aria-pressed={!list}
              onClick={() => setList(false)}
            >
              <Grid2X2 />
            </button>
            <button
              aria-label="List"
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              <List />
            </button>
          </div>
        </div>
        <section className={list ? "" : "gallery"}>
          {items.map((i) => (
            <article key={i.key} className={list ? "row" : "tile panel"}>
              <button className="photo" onClick={() => open(i)}>
                <img
                  src={i.url}
                  loading="lazy"
                  alt={"Details for " + i.key.slice(7, 19)}
                />
              </button>
              <div className="flex items-center justify-between grow px-2">
                <button onClick={() => open(i)}>
                  {i.key.slice(7, 15)}…{i.key.slice(71)} · {size(i.bytes)}
                </button>
                <button aria-label="Copy URL" onClick={() => copy(i.url)}>
                  <Link2 />
                </button>
              </div>
            </article>
          ))}
        </section>
        {loading ? (
          <p>Loading…</p>
        ) : cursor ? (
          <Button onClick={() => load(cursor)}>Load more</Button>
        ) : (
          !items.length &&
          !error && (
            <div className="empty">
              <Images />
              No published images yet
            </div>
          )
        )}
      </main>
      <dialog ref={modal} className="panel">
        <button
          className="float-right"
          aria-label="Close"
          onClick={() => modal.current?.close()}
        >
          <X />
        </button>
        {detail ? (
          <>
            <h2>{name || "Original image"}</h2>
            <img
              className="my-4 max-h-80 object-contain mx-auto"
              alt={name}
              src={detail.url}
            />
            <p>
              {detail.bytes.toLocaleString()} bytes ·{" "}
              {new Date(detail.modified).toLocaleString()}
            </p>
            <code>{detail.url}</code>
            <div className="flex flex-wrap gap-2 my-4">
              <Button onClick={() => copy(detail.url)}>Copy URL</Button>
              <button
                onClick={() => copy("![" + name + "](" + detail.url + ")")}
              >
                Copy Markdown
              </button>
              <button
                onClick={() =>
                  copy(
                    '<img src="' +
                      detail.url +
                      '" alt="' +
                      name
                        .replaceAll("&", "&amp;")
                        .replaceAll('"', "&quot;")
                        .replaceAll("<", "&lt;")
                        .replaceAll(">", "&gt;") +
                      '">',
                  )
                }
              >
                Copy HTML
              </button>
              <a target="_blank" rel="noreferrer" href={detail.url}>
                <ExternalLink />
                Open image
              </a>
              <button onClick={() => download(detail)}>
                <Download />
                Download original
              </button>
              <button className="danger" onClick={() => remove(detail)}>
                <Trash2 />
                Delete
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>Settings</h2>
            <strong>{email}</strong>
            <p>
              Estimates include these two buckets only. R2 allowances are shared
              across your account. Requests and storage above the allowance can
              incur charges. The soft ceiling cannot prevent concurrent writes.
            </p>
            <p>
              For a backup, use rclone copy with a read-only R2 profile. Keep
              the images/ paths and verify SHA-256 against filenames.
            </p>
            <Button onClick={() => load()}>Refresh usage</Button>{" "}
            <button onClick={() => signOut({ redirectTo: "/login" })}>
              Sign out
            </button>
          </>
        )}
        {notice}
      </dialog>
    </>
  );
}
