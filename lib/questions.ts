import "server-only";
import { getKV, setKV, audit, type Actor } from "./db";
import { EMPTY_BANK, resolveFields, type FieldDef, type QuestionBank } from "./intake/schema";

export function getBank(): QuestionBank {
  return { ...EMPTY_BANK, ...(getKV<QuestionBank>("questions") ?? {}) };
}

/** The live question set: base fields plus the team's edits. */
export function getDefs(): FieldDef[] {
  return resolveFields(getBank());
}

export function saveBank(bank: QuestionBank, actor: Actor) {
  setKV("questions", bank);
  audit(null, actor, "questions.updated", {
    overrides: Object.keys(bank.overrides).length,
    custom: bank.custom.map((c) => c.key),
  });
}
