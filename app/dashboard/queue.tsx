"use client";
import { useEffect, useRef, useState } from "react";
import { CloudUpload, Copy, X, RotateCw } from "lucide-react";
import { Button } from "../ui";
export async function api(
  path: string,
  data?: unknown,
  method = "POST",
  signal?: AbortSignal,
) {
  const res = await fetch("/api/" + path, {
    method: data ? method : "GET",
    headers: { "Content-Type": "application/json", "X-Kaito": "1" },
    body: data ? JSON.stringify(data) : undefined,
    signal,
    cache: "no-store",
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed");
  return result;
}
type Job = {
  file: File;
  preview: string;
  status: string;
  progress: number;
  ctrl: AbortController;
  url?: string;
};
function put(j: Job, grant: string, gateway: string, render: () => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", gateway);
    xhr.setRequestHeader("Authorization", "Bearer " + grant);
    xhr.setRequestHeader("Content-Type", j.file.type);
    xhr.timeout = 115000;
    xhr.upload.onprogress = (ev) => {
      j.progress = Math.round((100 * ev.loaded) / j.file.size);
      render();
    };
    xhr.onload = () =>
      xhr.status === 201 ? resolve() : reject(Error("Upload rejected"));
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () => reject(Error("Transfer interrupted"));
    j.ctrl.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(j.file);
  });
}
export default function Queue({
  enabled,
  max,
  refresh,
  copy,
}: {
  enabled: boolean;
  max: number;
  refresh: () => void;
  copy: (s: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const jobs = useRef<Job[]>([]);
  const busy = useRef(false);
  const [rows, setRows] = useState<Job[]>([]);
  const [error, setError] = useState("");
  const render = () => setRows([...jobs.current]);
  async function run() {
    if (busy.current) return;
    busy.current = true;
    try {
      for (;;) {
        const j = jobs.current.find((x) => x.status === "Queued");
        if (!j) break;
        const {
          file,
          ctrl: { signal },
        } = j;
        try {
          j.status = "Uploading";
          render();
          const { grant, gateway } = await api(
            "uploads/init",
            { name: file.name, type: file.type, size: file.size },
            "POST",
            signal,
          );
          signal.throwIfAborted();
          await put(j, grant, gateway, render);
          signal.throwIfAborted();
          j.status = "Verifying";
          render();
          const result = await api("uploads/finalize", { grant });
          j.url = result.url;
          j.status = result.duplicate ? "Already published" : "Published";
          refresh();
        } catch (err) {
          j.status = signal.aborted ? "Canceled" : (err as Error).message;
        }
        render();
      }
    } finally {
      busy.current = false;
    }
  }
  function add(files: FileList) {
    if (!enabled) return;
    setError("");
    for (const file of Array.from(files)) {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
        file.size > max ||
        !file.size
      ) {
        setError("Skipped unsupported or oversized file: " + file.name);
        continue;
      }
      jobs.current.push({
        file,
        preview: URL.createObjectURL(file),
        status: "Queued",
        progress: 0,
        ctrl: new AbortController(),
      });
    }
    render();
    void run();
  }
  useEffect(() => {
    function paste(ev: ClipboardEvent) {
      if (ev.clipboardData?.files.length) add(ev.clipboardData.files);
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  useEffect(() => {
    const list = jobs.current;
    return () => list.forEach((j) => URL.revokeObjectURL(j.preview));
  }, []);
  return (
    <>
      <section
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          add(e.dataTransfer.files);
        }}
      >
        <CloudUpload size={32} />
        <h2>
          {enabled
            ? "Drop images here or paste with Ctrl + V"
            : "Uploads paused"}
        </h2>
        <p>PNG, JPEG or WebP · Up to {max / 1048576} MiB each</p>
        <input
          hidden
          ref={picker}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
        <Button disabled={!enabled} onClick={() => picker.current?.click()}>
          Choose images
        </Button>
      </section>
      {error && <p role="alert">{error}</p>}
      {rows.map((j) => {
        const active = ["Queued", "Uploading", "Verifying"].includes(j.status);
        return (
          <article className="row" key={j.preview}>
            <img src={j.preview} alt="" />
            <div className="grow min-w-0">
              <strong className="block truncate">{j.file.name}</strong>
              <small>
                {j.file.type} · {j.file.size.toLocaleString()} B · {j.status}
              </small>
              {active && (
                <progress
                  aria-label="Upload progress"
                  className="block"
                  max="100"
                  value={j.progress}
                />
              )}
            </div>
            {j.url ? (
              <button
                aria-label="Copy uploaded URL"
                onClick={() => copy(j.url!)}
              >
                <Copy />
              </button>
            ) : (
              !active && (
                <button
                  aria-label="Retry"
                  onClick={() => {
                    j.ctrl = new AbortController();
                    j.status = "Queued";
                    j.progress = 0;
                    void run();
                  }}
                >
                  <RotateCw />
                </button>
              )
            )}
            <button
              disabled={j.status === "Verifying"}
              aria-label={active ? "Cancel" : "Dismiss"}
              onClick={() => {
                if (active) {
                  j.ctrl.abort();
                  j.status = "Canceled";
                } else {
                  URL.revokeObjectURL(j.preview);
                  jobs.current.splice(jobs.current.indexOf(j), 1);
                }
                render();
              }}
            >
              <X />
            </button>
          </article>
        );
      })}
    </>
  );
}
