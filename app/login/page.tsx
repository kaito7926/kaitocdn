"use client";
import { signIn } from "next-auth/react";
import { useEffect, useState } from "react";
import { Brand, Button } from "../ui";
import { LockKeyhole, Image as Picture } from "lucide-react";
export default function Login() {
  const [error, setError] = useState("");
  useEffect(() => {
    if (location.search.includes("error="))
      queueMicrotask(() =>
        setError("Access denied. Use the authorized Google account."),
      );
  }, []);
  return (
    <main className="login">
      <section className="panel">
        <Brand />
        <div className="art" aria-hidden>
          <div />
          <div />
          <div>
            <Picture size={46} strokeWidth={1.4} />
          </div>
        </div>
        <h1>Image library</h1>
        <p>Sign in to manage your original images and links.</p>
        <Button
          className="w-full my-6"
          onClick={async () => {
            try {
              const res = await fetch("/api/auth/providers");
              if (!res.ok) throw Error();
              await signIn("google", { redirectTo: "/dashboard" });
            } catch {
              setError("Google sign-in is unavailable. Try again later.");
            }
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M22 12.3c0-.8-.1-1.6-.2-2.3H12v4h5.6c-.5 2.5-2.7 4-5.6 4a6 6 0 1 1 4-10.5l3-3A10.3 10.3 0 1 0 12 22.3c6 0 10-4.2 10-10" />
          </svg>
          Continue with Google
        </Button>
        {error && <p role="alert">{error}</p>}
        <small className="flex gap-2 items-center justify-center">
          <LockKeyhole size={14} />
          Private access · Owner only
        </small>
      </section>
    </main>
  );
}
