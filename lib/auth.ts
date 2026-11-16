import "server-only";
import { cookies } from "next/headers";
import { ROLES, type Role } from "./config";
import type { Actor } from "./db";

// DEMO ONLY: a role switcher standing in for Microsoft Entra SSO. Each role
// gets a fictional persona so the audit trail reads naturally.
export const PERSONAS: Record<Role, { name: string; email: string }> = {
  requester: { name: "Alex Morgan", email: "alex.morgan@lsbu.test" },
  dpm: { name: "Priya Nair", email: "priya.nair@lsbu.test" },
  engineer: { name: "Tomás Reyes", email: "tomas.reyes@lsbu.test" },
  triage: { name: "Grace Lin", email: "grace.lin@lsbu.test" },
  leadership: { name: "Dr. Sam Okafor", email: "sam.okafor@lsbu.test" },
  governance: { name: "Finance & Infrastructure Panel", email: "fip@lsbu.test" },
  admin: { name: "System Admin", email: "admin@lsbu.test" },
};

export type Permission = "foundry" | "assess" | "decide" | "deliver" | "governance" | "admin";

const MATRIX: Record<Role, Permission[]> = {
  requester: [],
  dpm: ["foundry", "assess", "decide", "deliver", "governance"],
  engineer: ["foundry", "assess", "deliver"],
  triage: ["foundry", "assess", "decide"],
  leadership: ["foundry", "assess", "decide", "deliver", "governance"],
  governance: ["governance"],
  admin: ["foundry", "governance", "admin"],
};

export const can = (role: Role, p: Permission) => MATRIX[role].includes(p);

export async function currentRole(): Promise<Role> {
  const v = (await cookies()).get("demo_role")?.value as Role | undefined;
  return v && v in ROLES ? v : "dpm";
}

export async function currentActor(): Promise<Actor & { email: string }> {
  const role = await currentRole();
  return { role, ...PERSONAS[role] };
}

/** For API routes: returns the actor, or null if the role lacks the permission. */
export async function requirePermission(p: Permission) {
  const actor = await currentActor();
  return can(actor.role, p) ? actor : null;
}
