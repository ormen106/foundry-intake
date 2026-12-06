"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function ReplyBox({ token }: { token: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/track/${token}/reply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(data.error ?? "Something went wrong");
    setMessage("");
    router.refresh();
  }

  return (
    <div className="card-flat p-1.5">
      <textarea autoFocus value={message} onChange={(e) => setMessage(e.target.value)} rows={3} placeholder="Your answer" aria-label="Your answer"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }}
        className="w-full resize-none bg-transparent px-3 py-2 text-[14px] leading-relaxed outline-none placeholder:text-faint" />
      <div className="flex items-center justify-between px-2 pb-1">
        <span className="text-[12px] text-rose-700 dark:text-rose-400">{error}</span>
        <button onClick={send} disabled={busy || !message.trim()} className="btn btn-primary h-9">{busy ? "Sending…" : "Send reply"}</button>
      </div>
    </div>
  );
}
