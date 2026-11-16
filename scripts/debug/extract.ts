// Debug helper: run one extraction and print raw output + timing.
import { extract } from "../../lib/ai/interviewer";
const msg = process.argv[2] ?? "";
const t = Date.now();
extract(msg, "problem", {}, [{ role: "user", text: msg }]).then((r) => {
  console.log(JSON.stringify({ ms: Date.now() - t, live: r.meta.live, model: r.meta.model, extracted: r.extracted }, null, 2));
});
