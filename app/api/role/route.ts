import { NextResponse } from "next/server";
import { ROLES } from "@/lib/config";

// DEMO ONLY: switch the acting role (stand-in for SSO).
export async function POST(req: Request) {
  const { role } = (await req.json().catch(() => ({}))) as { role?: string };
  if (!role || !(role in ROLES)) return NextResponse.json({ error: "Unknown role" }, { status: 400 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set("demo_role", role, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
