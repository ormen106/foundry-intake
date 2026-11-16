import type { Stage } from "./config";

/** What a requester sees: plain-language status, never internal scores. */
export function requesterStatus(stage: Stage): { label: string; step: number; tone: string; title: string; sub: string } {
  switch (stage) {
    case "new":
      return { label: "With the Foundry", step: 1, tone: "bg-indigo-50 text-indigo-700", title: "We've got it", sub: "A person on the Foundry team will review it, usually within a few working days." };
    case "more_info":
      return { label: "We have a question", step: 1, tone: "bg-amber-50 text-amber-800", title: "We have a quick question", sub: "Reply below and we'll pick it straight back up." };
    case "backlog":
      return { label: "Accepted", step: 2, tone: "bg-emerald-50 text-emerald-700", title: "Accepted — it's on our list", sub: "We'll be in touch to plan the work." };
    case "in_delivery":
    case "testing":
      return { label: "Being built", step: 3, tone: "bg-violet-50 text-violet-700", title: "We're building it", sub: "We may ask you to help test it soon." };
    case "live":
    case "benefits_review":
    case "closed":
      return { label: "Live", step: 4, tone: "bg-emerald-50 text-emerald-700", title: "It's live", sub: "Thanks for the idea. We'll check in to measure the difference it makes." };
    case "on_hold":
      return { label: "On hold", step: 2, tone: "bg-zinc-100 text-zinc-700", title: "Paused for now", sub: "Here's why, and when we'll look again." };
    case "redirected":
      return { label: "Passed on", step: 2, tone: "bg-cyan-50 text-cyan-800", title: "Best handled elsewhere", sub: "Here's where it's gone, and why." };
    case "rejected":
      return { label: "Not taken forward", step: 2, tone: "bg-rose-50 text-rose-700", title: "Not one for us this time", sub: "Here's why, and what you could try instead." };
  }
}

export const REQUESTER_STEPS = ["Submitted", "Decision", "Being built", "Live"];
