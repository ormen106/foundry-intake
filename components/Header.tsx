import Link from "next/link";
import { can, currentActor } from "@/lib/auth";
import { ROLES } from "@/lib/config";
import NavLinks from "./NavLinks";
import RoleSwitcher from "./RoleSwitcher";
import ThemeToggle from "./ThemeToggle";

export default async function Header() {
  const actor = await currentActor();
  const links: { href: string; label: string }[] = [];
  if (actor.role === "requester") links.push({ href: "/me", label: "My requests" });
  if (can(actor.role, "foundry")) {
    links.push(
      { href: "/foundry", label: "Overview" },
      { href: "/foundry/inbox", label: "Inbox" },
      { href: "/foundry/fast-lane", label: "Fast lane" },
      { href: "/foundry/pipeline", label: "Pipeline" },
    );
  }
  if (can(actor.role, "governance")) links.push({ href: "/governance", label: "Reporting" });
  if (can(actor.role, "admin")) links.push({ href: "/admin", label: "Admin" });

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl backdrop-saturate-150">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-[14px] font-semibold tracking-tight">
          <span className="grid size-6 place-items-center rounded-md bg-ink text-[10px] font-bold text-canvas">AF</span>
          <span className="hidden sm:block">AI Foundry</span>
        </Link>
        <NavLinks links={links} />
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeToggle />
          <RoleSwitcher
            role={actor.role}
            name={actor.name}
            roles={Object.entries(ROLES).map(([k, v]) => ({ key: k, label: v.label, desc: v.desc }))}
          />
          <Link href="/new" className="btn btn-primary ml-1 hidden h-9 sm:inline-flex">New request</Link>
        </div>
      </div>
    </header>
  );
}
