import "server-only";
import { NextResponse } from "next/server";
import { requirePermission, type Permission } from "./auth";
import { getOpportunity } from "./db";

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Shared guard for /api/opportunities/[id]/* routes: permission + existing opportunity + JSON body. */
export async function guard<T>(req: Request, params: Promise<{ id: string }>, perm: Permission) {
  const actor = await requirePermission(perm);
  if (!actor) return { error: fail("Your role can't do that.", 403) } as const;
  const opp = getOpportunity(Number((await params).id));
  if (!opp) return { error: fail("Not found", 404) } as const;
  const body = ((await req.json().catch(() => ({}))) ?? {}) as T;
  return { actor, opp, body } as const;
}
