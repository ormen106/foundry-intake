// Demo data: ~20 anonymised opportunities across business areas and every
// stage, including a hackathon batch and fast-lane cases. Each one goes through
// the real triage pipeline (in simulator mode), then decisions, delivery and
// benefits are played out with back-dated timestamps.
//
// Run: npm run seed   (wipes the local database first)
import { addBenefit, db, decide, getTriage, moveStage, resetAll, setFinalScore, updateDelivery, updateReadiness, type Actor } from "../lib/db";
import { involvesPersonalData } from "../lib/readiness";
import type { Fields } from "../lib/intake/schema";
import type { Outcome, Stage } from "../lib/config";
import { runTriage } from "../lib/ai/triage";
import { mockReply } from "../lib/ai/mock";
import { createOpportunity } from "../lib/db";

const DAY = 864e5;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString();
const priya: Actor = { name: "Priya Nair", role: "dpm" };
const tomas: Actor = { name: "Tomás Reyes", role: "engineer" };
const grace: Actor = { name: "Grace Lin", role: "triage" };

type Seed = {
  f: Record<string, string | string[]>;
  who: [string, string];
  daysAgo: number;
  aiFilled?: string[]; // fields shown as AI-extracted
  to?: Stage;
  outcome?: Outcome;
  owner?: string;
  blocked?: string;
  actual?: { hours?: number; gbp?: number; note: string };
  question?: string;
};

const S: Seed[] = [
  { daysAgo: 64, to: "closed", owner: "Tomás Reyes", who: ["Priya Shah", "p.shah@lsbu.test"], aiFilled: ["frequency", "people", "duration", "tools"],
    actual: { hours: 26, gbp: 8700, note: "Measured over 6 weeks: report now builds itself" },
    f: { problem: "Every Monday three of us copy enrolment numbers from separate Excel workbooks into one report for the Dean.", team: "Admissions team", business_area: "Student Services", frequency: "weekly", people: "2-5", duration: "1-4h", tools: "Excel, SharePoint, PowerPoint", data: ["none"], outcome: "The report builds itself from the workbooks and we spend Monday on follow-ups.", impact: "4", urgency: "soon", owner: "Admissions Manager", source: "individual" } },
  { daysAgo: 41, to: "live", owner: "Tomás Reyes", who: ["Amelia Brooks", "a.brooks@lsbu.test"], aiFilled: ["frequency", "data"],
    actual: { hours: 18, note: "Line managers now get automatic nudges; chasing time down ~80%" },
    f: { problem: "We chase line managers by email to approve timesheets before payroll closes each month. It takes our team most of two days.", team: "HR Operations", business_area: "HR", frequency: "monthly", people: "2-5", duration: "day", tools: "Outlook, Excel, iTrent", data: ["staff"], outcome: "Automatic reminders and a live list of who is still outstanding.", impact: "4", urgency: "soon", owner: "HR Operations Manager", source: "individual" } },
  { daysAgo: 35, to: "in_delivery", owner: "Tomás Reyes", who: ["Hannah Cole", "h.cole@lsbu.test"], aiFilled: ["frequency", "people", "duration", "tools", "data"],
    f: { problem: "We rekey staff training records from emailed PDF certificates into iTrent every week, and we make typos.", team: "HR administrators", business_area: "HR", frequency: "weekly", people: "2-5", duration: "1-4h", tools: "Outlook, PDF, iTrent", data: ["staff"], outcome: "Certificates are read automatically and records land in iTrent; we only check exceptions.", impact: "4", urgency: "soon", owner: "HR Operations Manager", source: "team" } },
  { daysAgo: 30, to: "testing", owner: "Priya Nair", blocked: "Waiting for Agresso API access from IT", who: ["Grace Lin", "g.lin@lsbu.test"],
    f: { problem: "Checking supplier invoices against purchase orders is manual and slow, around 300 invoices a week.", team: "Accounts payable", business_area: "Finance", frequency: "daily", people: "2-5", duration: "1-4h", tools: "Agresso, Outlook, Excel", data: ["financial"], outcome: "Mismatches get flagged automatically so we only review the exceptions.", impact: "5", urgency: "none", owner: "AP Team Lead", source: "individual" } },
  { daysAgo: 22, to: "backlog", who: ["Tom Okafor", "t.okafor@lsbu.test"], aiFilled: ["frequency", "people"],
    f: { problem: "Students email the same questions about resit deadlines dozens of times a day during exam season.", team: "Student Services advisers", business_area: "Student Services", frequency: "several_day", people: "6-20", duration: "lt15", tools: "Shared inbox, Teams, SITS", data: ["students"], outcome: "Students get an instant, correct answer and advisers handle only the tricky cases.", impact: "5", urgency: "deadline", deadline: new Date(Date.now() + 40 * DAY).toISOString().slice(0, 10), owner: "Head of Student Services", source: "team" } },
  { daysAgo: 52, to: "closed", owner: "Priya Nair", who: ["Leo Grant", "l.grant@lsbu.test"], actual: { hours: 9, gbp: 3000, note: "Receipt checks automated; 2 FTE-days a month freed" },
    f: { problem: "Checking expense receipts against claims by hand takes a full day each month.", team: "Expenses team", business_area: "Finance", frequency: "monthly", people: "2-5", duration: "day", tools: "Unit4, PDF, Excel", data: ["financial", "staff"], outcome: "Receipts are matched automatically and odd ones flagged.", impact: "3", urgency: "none", owner: "Finance Systems Lead", source: "individual" } },
  { daysAgo: 28, to: "benefits_review", owner: "Tomás Reyes", who: ["Nadia Bell", "n.bell@lsbu.test"], actual: { hours: 6, note: "FOI requests tracked in one list with automatic due-date alerts" },
    f: { problem: "We track Freedom of Information requests in a spreadsheet and sometimes miss the 20-day deadline.", team: "Information Compliance", business_area: "Legal", frequency: "weekly", people: "2-5", duration: "15-60", tools: "Excel, Outlook", data: ["none"], outcome: "No more missed deadlines and a clear audit trail.", impact: "4", urgency: "soon", owner: "Information Compliance Officer", source: "individual" } },
  { daysAgo: 18, to: "on_hold", outcome: "hold", who: ["Daniel Reyes", "d.reyes@lsbu.test"],
    f: { problem: "Writing first drafts of module feedback summaries for external examiners.", team: "Module leaders", business_area: "Academic school", frequency: "monthly", people: "6-20", duration: "1-4h", tools: "Word, Moodle", data: ["unsure"], outcome: "A solid first draft we just edit.", impact: "3", urgency: "none", owner: "Not sure", source: "individual" } },
  // Estates hackathon batch
  { daysAgo: 14, to: "backlog", who: ["Mo Ahmed", "m.ahmed@lsbu.test"],
    f: { problem: "Maintenance requests arrive as free-text emails and we retype them into the helpdesk system.", team: "Estates helpdesk", business_area: "Estates", frequency: "several_day", people: "2-5", duration: "lt15", tools: "Outlook, Planon", data: ["none"], outcome: "Requests are logged automatically with the right category and building.", impact: "4", urgency: "soon", owner: "Estates Helpdesk Manager", source: "hackathon" } },
  { daysAgo: 14, to: "in_delivery", owner: "Priya Nair", who: ["Sara Novak", "s.novak@lsbu.test"],
    f: { problem: "Building space utilisation is reported from door counts pasted into a spreadsheet each month.", team: "Space planning", business_area: "Estates", frequency: "monthly", people: "1", duration: "day", tools: "Excel, Power BI", data: ["none"], outcome: "A live utilisation dashboard.", impact: "3", urgency: "none", owner: "Space Planner", source: "hackathon" } },
  { daysAgo: 13, who: ["Mo Ahmed", "m.ahmed@lsbu.test"],
    f: { problem: "Energy meter readings are typed from photos into a spreadsheet every week.", team: "Sustainability team", business_area: "Estates", frequency: "weekly", people: "1", duration: "1-4h", tools: "Excel, phone photos", data: ["none"], outcome: "Readings captured once and charted automatically.", impact: "3", urgency: "none", owner: "Sustainability Lead", source: "hackathon" } },
  { daysAgo: 13, to: "redirected", outcome: "redirect", who: ["Ruth Mensah", "r.mensah@lsbu.test"],
    f: { problem: "Contractor sign-in sheets are on paper at reception and get lost.", team: "Estates reception", business_area: "Estates", frequency: "daily", people: "6-20", duration: "lt15", tools: "paper", data: ["none"], outcome: "A simple digital sign-in.", impact: "2", urgency: "none", owner: "Reception Supervisor", source: "hackathon" } },
  // Waiting on the Foundry (new)
  { daysAgo: 6, who: ["Alex Morgan", "alex.morgan@lsbu.test"], aiFilled: ["frequency", "people", "duration"],
    f: { problem: "Room bookings clash because two teams keep separate booking spreadsheets for the same rooms.", team: "Timetabling", business_area: "Estates", frequency: "daily", people: "2-5", duration: "15-60", tools: "Excel, Outlook calendars", data: ["none"], outcome: "One booking source and clash warnings.", impact: "4", urgency: "soon", owner: "Timetabling Manager", source: "individual" } },
  { daysAgo: 4, who: ["Jo Fraser", "j.fraser@lsbu.test"],
    f: { problem: "New supplier onboarding uses a Word form that we email back and forth, then retype into Agresso.", team: "Procurement", business_area: "Procurement", frequency: "weekly", people: "2-5", duration: "1-4h", tools: "Word, Outlook, Agresso", data: ["financial"], outcome: "Suppliers fill one online form and the data flows into Agresso.", impact: "4", urgency: "none", owner: "Procurement Manager", source: "individual" } },
  { daysAgo: 2, who: ["Alex Morgan", "alex.morgan@lsbu.test"],
    f: { problem: "Applicant document checks for international students are done by eye against a checklist.", team: "International admissions", business_area: "Student Services", frequency: "several_day", people: "6-20", duration: "15-60", tools: "SITS, PDF, Excel", data: ["students"], outcome: "Missing documents are flagged automatically before an adviser looks.", impact: "5", urgency: "deadline", deadline: new Date(Date.now() + 25 * DAY).toISOString().slice(0, 10), owner: "International Admissions Lead", source: "individual" } },
  { daysAgo: 9, to: "more_info", outcome: "more_info", who: ["Alex Morgan", "alex.morgan@lsbu.test"], question: "Thanks Alex — could you tell us roughly how many contracts come up for renewal each month, and where the renewal dates are kept today?",
    f: { problem: "Contract renewals get missed because the dates live in different places.", team: "Legal services", business_area: "Legal", frequency: "monthly", people: "1", duration: "1-4h", tools: "Not sure", data: ["unsure"], outcome: "Reminders before every renewal.", impact: "3", urgency: "none", owner: "Not sure", source: "individual" } },
  // Fast-lane candidates
  { daysAgo: 3, who: ["Kim Patel", "k.patel@lsbu.test"],
    f: { problem: "I need to merge two spreadsheets of budget codes and remove duplicates every month.", team: "School finance", business_area: "Finance", frequency: "monthly", people: "1", duration: "15-60", tools: "Excel", data: ["financial"], outcome: "One clean list.", impact: "2", urgency: "none", owner: "Me", source: "individual" } },
  { daysAgo: 1, who: ["Ben Ola", "b.ola@lsbu.test"],
    f: { problem: "My laptop keeps freezing and I can't log in to the VPN from home.", team: "Marketing", business_area: "IT / Digital", frequency: "daily", people: "1", duration: "15-60", tools: "Laptop, VPN", data: ["none"], outcome: "A working laptop.", impact: "3", urgency: "soon", owner: "Me", source: "individual" } },
  { daysAgo: 5, who: ["Sam Patel", "s.patel@lsbu.test"],
    f: { problem: "Replace the whole student records system with a brand new modern system.", team: "Registry", business_area: "Student Services", frequency: "once", duration: "day", tools: "SITS", data: ["students"], outcome: "A better system.", impact: "5", urgency: "none", owner: "Not sure", source: "individual" } },
  { daysAgo: 2, who: ["Owen Price", "o.price@lsbu.test"],
    f: { problem: "We chase line managers by email to approve timesheets before payroll each month and it takes days.", team: "Payroll", business_area: "HR", frequency: "monthly", people: "2-5", duration: "day", tools: "Outlook, Excel", data: ["staff"], outcome: "Automatic reminders to managers.", impact: "4", urgency: "soon", owner: "Payroll Manager", source: "team" } },
];

const STAGE_PATH: Stage[] = ["backlog", "in_delivery", "testing", "live", "benefits_review", "closed"];
const paths = ["ai", "ai_edited", "ai_steered", "ai", "manual", "ai_edited"];

async function main() {
  // Seed with the simulator so it's fast, offline and identical on every laptop.
  process.env.AI_MODE ??= "mock";
  resetAll();
  let n = 0;
  for (const s of S) {
    const created = ago(s.daysAgo);
    const fields: Fields = {};
    for (const [k, v] of Object.entries(s.f)) {
      const ai = s.aiFilled?.includes(k);
      fields[k] = { value: v, source: ai ? "ai" : "user", confidence: ai ? 0.85 : 1, quote: ai ? String(s.f.problem).slice(0, 60) : undefined };
    }
    fields.contact = { value: s.who, source: "user", confidence: 1 };
    const o = createOpportunity({
      title: String(s.f.problem).split(/(?<=[.!?])\s/)[0].slice(0, 80),
      fields,
      transcript: [{ role: "assistant", text: "What's slowing you or your team down?", field: "problem" }, { role: "user", text: String(s.f.problem), field: "problem" }],
      extras: [],
      level: 2,
      createdAt: created,
    });
    await runTriage(o.id, ago(s.daysAgo - 0.02));
    const t = getTriage(o.id)!.data;
    if (!s.to) { n++; continue; }

    // A person reviews the AI scores (sometimes adjusting one) and decides.
    const decidedAt = ago(Math.max(0.1, s.daysAgo - 1.5));
    for (const sc of t.scores) {
      const tweak = sc.criterion === "strategic" && n % 3 === 0 ? Math.min(5, sc.score + 1) : sc.score;
      setFinalScore(o.id, sc.criterion, tweak, n % 2 ? priya : grace);
    }
    const outcome: Outcome = s.outcome ?? "advance";
    decide(o.id, {
      outcome,
      rationale: outcome === "advance" ? "Clear time saving, small build, owner identified." : outcome === "hold" ? "Worth doing; lower value than current queue." : outcome === "redirect" ? "Facilities' visitor system already covers this." : "Need volumes before we can size it.",
      reply: s.question ?? mockReply(outcome, s.who[0], String(s.f.problem).slice(0, 60), outcome === "redirect" ? "The Estates visitor management system already supports contractor sign-in, so we've passed this to the Facilities systems team." : ""),
      composePath: paths[n % paths.length],
      redirectTo: outcome === "redirect" ? "Digital portfolio team" : undefined,
      aiSuggested: t.suggestedOutcome,
    }, n % 2 ? priya : grace, decidedAt);

    if (STAGE_PATH.includes(s.to)) {
      const steps = STAGE_PATH.slice(1, STAGE_PATH.indexOf(s.to) + 1);
      // Go-live controls (client, 16 Nov): owner, tester and data check before build; acceptance before live.
      const moveDays = (i: number) => Math.max(0.05, s.daysAgo - 2 - (i + 1) * ((s.daysAgo - 3) / (steps.length + 1)));
      const at = (st: Stage) => ago(moveDays(steps.indexOf(st)) + 0.01); // just before that move
      if (steps.includes("in_delivery")) {
        const personal = involvesPersonalData(Object.fromEntries(Object.entries(s.f).map(([k, v]) => [k, { value: v as string | string[], source: "user" as const, confidence: 1 }])));
        updateReadiness(o.id, {
          businessOwner: String(s.f.owner), tester: s.who[0],
          ...(personal ? { dpiaStatus: "done" as const, dpiaNote: "DPIA screening with the Data Protection Officer" } : {}),
        }, priya, at("in_delivery"));
      }
      if (steps.includes("live")) updateReadiness(o.id, { support: "IT Service Desk, category 'AI Foundry'", accept: true }, priya, at("live"));
      steps.forEach((st, i) => {
        const at = ago(moveDays(i));
        moveStage(o.id, st, tomas, st === "live" ? "Good news — your solution is now live. We'll check in over the next few weeks to measure the difference it makes." : undefined, at);
      });
      if (s.owner || s.blocked) updateDelivery(o.id, { owner: s.owner ?? null, blocked: !!s.blocked, blockedReason: s.blocked ?? null }, priya);
      if (s.actual) {
        addBenefit(o.id, { category: "efficiency", kind: "actual", hoursMonth: s.actual.hours ?? null, gbpYear: null, note: s.actual.note }, priya, ago(Math.max(0.05, s.daysAgo / 6)));
        if (s.actual.gbp) addBenefit(o.id, { category: "financial", kind: "actual", hoursMonth: null, gbpYear: s.actual.gbp, note: "Staff time valued at £28/h" }, priya, ago(Math.max(0.05, s.daysAgo / 6)));
      }
    }
    n++;
  }
  // Ages on the board should reflect the back-dated history.
  db.prepare(`UPDATE opportunities SET updated_at = stage_changed_at`).run();
  console.log(`Seeded ${S.length} opportunities.`);
}

main();
