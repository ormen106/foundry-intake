import type { Metadata } from "next";
import { Suspense } from "react";
import { currentActor } from "@/lib/auth";
import { getDefs } from "@/lib/questions";
import Canvas from "@/components/intake/IntakeClient";

export const metadata: Metadata = { title: "New request" };

// Which AI features run is set by the Foundry team in Admin (applied on the server each change).
async function NewIntake() {
  const actor = await currentActor();
  return <Canvas persona={{ name: actor.name, email: actor.email }} defs={getDefs()} />;
}

export default function NewPage() {
  return (
    <Suspense fallback={<div className="flex-1" />}>
      <NewIntake />
    </Suspense>
  );
}
