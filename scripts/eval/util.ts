// Thin adapters so the harness keeps working as the schema API evolves.
import { finalFields } from "../../lib/intake/controller";
import { fieldDef as fd, type Fields } from "../../lib/intake/schema";

export const fieldDef = (k: string) => fd(k);
export const finalFieldsFor = (f: Fields) => finalFields(f);
