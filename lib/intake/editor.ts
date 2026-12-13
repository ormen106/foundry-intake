// The shape of one question for the editor, and how a bank field becomes one.
// Pure, so both server pages and client components can use it.
import type { FieldDef, Option } from "./schema";

/** One question on the canvas, from the bank or written by the AI. */
export type EditorQ = {
  id: string;
  title: string;
  kind: FieldDef["kind"];
  help?: string;
  options?: Option[];
  exclusive?: string[];
  scale?: { low: string; high: string };
  placeholder?: string;
  allowUnsure?: boolean;
  amount?: boolean;
};

/** The editor question for a bank field. */
export function editorQFor(d: FieldDef): EditorQ {
  return {
    id: d.key, title: d.question, kind: d.kind, help: d.help, options: d.options, exclusive: d.exclusive, scale: d.scale,
    placeholder: d.placeholder, allowUnsure: d.kind === "text",
  };
}
