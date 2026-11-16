import type { Metadata } from "next";
import { Suspense } from "react";
import { currentActor } from "@/lib/auth";
import { getSettings } from "@/lib/db";
import { getDefs } from "@/lib/questions";
import Intake from "@/components/intake/IntakeClient";

export const metadata: Metadata = { title: "New request" };

async function NewIntake({ searchParams }: { searchParams: PageProps<"/new">["searchParams"] }) {
  const actor = await currentActor();
  const settings = getSettings();
  // The Foundry team sets the AI level in Admin. `?level=0..3` is a testing override.
  const q = Number((await searchParams).level);
  const level = Number.isInteger(q) && q >= 0 && q <= 3 ? q : settings.dialLevel;
  return <Intake key={level} persona={{ name: actor.name, email: actor.email }} level={level} defs={getDefs()} />;
}

export default function NewPage(props: PageProps<"/new">) {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <NewIntake searchParams={props.searchParams} />
    </Suspense>
  );
}
