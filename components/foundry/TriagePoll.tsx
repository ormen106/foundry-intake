"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** While the background assessment runs, refresh every few seconds. */
export default function TriagePoll() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [router]);
  return (
    <div className="card-flat flex items-center gap-3 px-5 py-4 text-[13px]">
      <span className="spinner text-muted" />
      <div>
        <p className="font-medium">Preparing the AI assessment</p>
        <p className="text-muted">Suggested scores, outcome, benefit estimate and reply draft. Usually 10–30 seconds on local models.</p>
      </div>
    </div>
  );
}

export function RetriageButton({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button disabled={busy} onClick={async () => { setBusy(true); await fetch(`/api/opportunities/${id}/retriage`, { method: "POST" }); router.refresh(); }} className="btn btn-secondary h-8 text-[13px]">
      {busy ? "Running…" : "Re-run AI assessment"}
    </button>
  );
}
