import { extract } from "../../lib/ai/interviewer";
const msg = process.argv[2] ?? "";
extract(msg, "problem", { problem: { value: msg, source: "user", confidence: 1 } }, [{ role: "assistant", text: "What's slowing you or your team down?", field: "problem" }, { role: "user", text: msg }]).then((r) =>
  console.log(JSON.stringify({ live: r.meta.live, extracted: r.extracted.map((e) => `${e.field}=${e.value} (${e.confidence}) «${e.quote}»`) }, null, 2)));
