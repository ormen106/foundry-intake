import { NextResponse } from "next/server";
import { addSupporter, getOpportunity } from "@/lib/db";
import { cleanFields } from "@/lib/intake/controller";
import type { IntakeState } from "@/lib/intake/controller";
import { hoursPerYear } from "@/lib/scoring";

/** What a supporter adds to the request they join. */
const KEEP = ["problem", "team", "business_area", "frequency", "people", "duration", "tools", "outcome", "shape"];

// Join a similar request instead of sending a new one: the person's team, numbers
// and own words are added to it, so the Foundry sees the wider demand.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { state?: IntakeState; id?: number } | null;
  const o = body?.id ? getOpportunity(Number(body.id)) : null;
  if (!o || ["closed", "rejected"].includes(o.stage)) return NextResponse.json({ error: "That request can't be joined." }, { status: 404 });
  if (!body?.state?.fields) return NextResponse.json({ error: "Missing intake" }, { status: 400 });
  const fields = cleanFields(body.state.fields);
  const contact = fields.contact?.value as string[] | undefined;
  if (!contact || !fields.problem || !fields.team) return NextResponse.json({ error: "Some details are missing." }, { status: 422 });
  addSupporter(o.id, {
    name: contact[0], email: contact[1], team: String(fields.team.value), businessArea: fields.business_area ? String(fields.business_area.value) : undefined,
    hoursPerYear: hoursPerYear(fields), fields: Object.fromEntries(KEEP.filter((k) => fields[k]).map((k) => [k, fields[k]])),
  });
  return NextResponse.json({ ref: o.ref, title: o.title }, { status: 201 });
}
