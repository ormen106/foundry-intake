// The process strip: the task drawn as three boxes (where it starts, the manual
// step, where it ends up), built from the record. Pure functions, safe in the browser.
import { MIN_CONFIDENCE } from "./controller";
import { optionLabel, type FieldDef, type Fields } from "./schema";
import { blankText } from "./sentence";

export type StripBox = { label: string; sub?: string; manual?: boolean; automated?: boolean; warn?: string };
export type Strip = { today: StripBox[]; fixed: StripBox[] | null };

type ShapeStrip = { start: (f: Fields, l: (k: string) => string | undefined) => StripBox; step: string; end: (f: Fields, l: (k: string) => string | undefined) => StripBox };

const SHAPES: Record<string, ShapeStrip> = {
  moving_data: {
    start: (f) => ({ label: text(f, "tools") ?? "Several sources", sub: "where it starts" }),
    step: "Copied by hand",
    end: (_f, l) => ({ label: "The finished result", sub: l("md_users") ? `used by: ${l("md_users")!.toLowerCase()}` : undefined }),
  },
  answering: {
    start: (_f, l) => ({ label: "Questions come in", sub: [l("ans_who"), l("ans_volume") && `${l("ans_volume")} a week`].filter(Boolean).join(" · ") || undefined }),
    step: "Answered one by one",
    end: () => ({ label: "Answer sent" }),
  },
  chasing: {
    start: (_f, l) => ({ label: "Sent for sign-off", sub: l("ch_signoffs") ? `${l("ch_signoffs")!.toLowerCase()} to sign` : undefined }),
    step: "Chased by hand",
    end: () => ({ label: "Signed off" }),
  },
  documents: {
    start: (f) => ({ label: "Details gathered", sub: text(f, "tools") }),
    step: "Written each time",
    end: (_f, l) => ({ label: "Document sent", sub: l("doc_check") && l("doc_check") !== "No" ? "checked first" : undefined }),
  },
  finding: {
    start: (f, l) => ({ label: text(f, "tools") ?? "Several places", sub: l("find_places") ? `${l("find_places")!.toLowerCase()} places` : undefined }),
    step: "Searched by hand",
    end: () => ({ label: "Information found" }),
  },
  other: {
    start: (f) => ({ label: text(f, "tools") ?? "Today", sub: "where it starts" }),
    step: "Done by hand",
    end: () => ({ label: "Done" }),
  },
};

const sure = (f: Fields, k: string) => {
  const v = f[k];
  return v && (v.source !== "ai" || v.confidence >= MIN_CONFIDENCE) ? v : undefined;
};
const text = (f: Fields, k: string) => (sure(f, k) && sure(f, k)!.value !== "Not sure" ? blankText(k, f) ?? undefined : undefined);

const MISTAKES = /\b(typos?|mistakes?|errors?|wrong|rework|re-?do)\b/i;

/** The strip for the current record, or null until the kind of task is known. */
export function stripFor(fields: Fields, defs: FieldDef[]): Strip | null {
  const shape = String(sure(fields, "shape")?.value ?? "");
  const cfg = SHAPES[shape];
  if (!cfg) return null;
  const l = (k: string) => (sure(fields, k) ? optionLabel(k, String(sure(fields, k)!.value), defs) : undefined);

  const warn =
    Number(sure(fields, "errors")?.value) >= 3 || MISTAKES.test(String(fields.problem?.value ?? "")) ? "Mistakes happen"
    : sure(fields, "ch_late")?.value === "risk" ? "Risk when late"
    : undefined;
  const sub = [text(fields, "people"), text(fields, "duration"), text(fields, "frequency")].filter(Boolean).join(" · ") || undefined;
  const start = cfg.start(fields, l);
  const end = cfg.end(fields, l);
  const today: StripBox[] = [start, { label: cfg.step, sub, manual: true, warn }, end];

  const outcome = text(fields, "outcome");
  const fixed: StripBox[] | null = outcome
    ? [start, { label: "Handled for you", sub: outcome.length > 70 ? outcome.slice(0, 67).trimEnd() + "…" : outcome, automated: true }, end]
    : null;
  return { today, fixed };
}
