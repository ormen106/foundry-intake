// Debug helper: run the first two intake turns and print what was extracted.
import { initialState } from "../../lib/intake/controller";
import { processTurn } from "../../lib/intake/turn";
const msg = process.argv[2] ?? "";
(async () => {
  let s = (await processTurn(initialState(2), {}, 3)).state;
  const t = Date.now();
  const r = await processTurn(s, { message: msg }, 3);
  s = r.state;
  console.log(JSON.stringify({ ms: Date.now() - t, live: r.aiLive, pending: s.pending, learned: s.learned,
    fields: Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, `${JSON.stringify(v.value)} ${v.source} ${v.confidence} «${v.quote ?? ""}»`])) }, null, 2));
})();
