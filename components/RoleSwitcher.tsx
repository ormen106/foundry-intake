"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type R = { key: string; label: string; desc: string };

/** Demo only: act as any role. Stands in for Microsoft Entra sign-in. */
export default function RoleSwitcher({ role, name, roles }: { role: string; name: string; roles: R[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = roles.find((r) => r.key === role);

  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  async function pick(key: string) {
    setOpen(false);
    await fetch("/api/role", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role: key }) });
    router.push(key === "requester" ? "/me" : key === "governance" ? "/governance" : key === "admin" ? "/admin" : "/foundry");
    router.refresh();
  }

  const initials = name.replace("Dr. ", "").split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="flex h-9 items-center gap-2 rounded-lg pr-2 pl-1 text-left text-sm transition hover:bg-sunken">
        <span className="grid size-7 place-items-center rounded-full bg-sunken text-[11px] font-semibold text-ink-soft shadow-[inset_0_0_0_1px_var(--line)]">{initials}</span>
        <span className="hidden leading-tight md:block">
          <span className="block text-[12px] font-medium">{name}</span>
          <span className="block text-[11px] text-muted">{current?.label}</span>
        </span>
        <svg viewBox="0 0 16 16" className="size-3.5 text-muted" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 6l4 4 4-4" /></svg>
      </button>
      {open && (
        <div role="menu" className="card-lift animate-rise absolute right-0 z-40 mt-2 w-72 p-1.5">
          <p className="px-2.5 pt-1.5 pb-2 text-[11px] text-muted">Demo role (stands in for sign-in)</p>
          {roles.map((r) => (
            <button key={r.key} role="menuitemradio" aria-checked={r.key === role} onClick={() => pick(r.key)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition ${r.key === role ? "bg-sunken" : "hover:bg-sunken"}`}>
              <span>
                <span className="block text-[13px] font-medium">{r.label}</span>
                <span className="block text-[12px] text-muted">{r.desc}</span>
              </span>
              {r.key === role && <svg viewBox="0 0 16 16" className="size-4 text-ink" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M3.5 8.5l3 3 6-7" /></svg>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
