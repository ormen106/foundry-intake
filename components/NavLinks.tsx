"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="-mx-1 flex min-w-0 items-center gap-0.5 overflow-x-auto text-[13px]">
      {links.map((l) => {
        const on = l.href === "/foundry" ? path === "/foundry" || path.startsWith("/foundry/o/") : path.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}
            className={`whitespace-nowrap rounded-md px-2.5 py-1.5 transition ${on ? "bg-surface font-medium text-ink shadow-[var(--shadow-1)]" : "text-muted hover:text-ink"}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
