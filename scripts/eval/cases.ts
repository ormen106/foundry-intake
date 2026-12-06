// Labelled evaluation cases. Each has:
//  - text: the requester's first answer ("What's slowing you down?")
//  - truth: the fields a careful human would extract from that text ALONE
//  - answers: how the simulated requester answers any later question
//  - expect: what a sensible triage panel would conclude (our labels, to be reviewed by the team)
import type { FastLaneCategory, Outcome } from "../../lib/config";

export type Case = {
  id: string;
  kind: "rich" | "partial" | "vague" | "quick";
  text: string;
  truth: Record<string, string | string[]>;
  /** Not stated outright but a fair inference (e.g. "budget codes" → Finance). Not counted as errors. */
  acceptable?: Record<string, string | string[]>;
  answers?: Record<string, string | string[]>;
  expect: { outcome: Outcome[]; fastLane: FastLaneCategory | null };
  /** Not used when tuning prompts or rails: reported separately to check the changes generalise. */
  heldOut?: boolean;
};

/** Defaults for any question not covered by a case's own answers. */
export const DEFAULT_ANSWERS: Record<string, string | string[]> = {
  team: "Not sure", business_area: "Other", frequency: "weekly", people: "2-5", duration: "15-60",
  tools: "Not sure", data: ["unsure"], outcome: "It takes less time and has fewer mistakes.", impact: "3",
  urgency: "none", owner: "Not sure", source: "individual",
  deadline: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
  data_access: "export", errors: "3", beneficiaries: "team", tester: "Not sure",
};

export const CASES: Case[] = [
  {
    id: "hr-certificates", kind: "rich",
    text: "In HR we rekey staff training certificates from emailed PDFs into iTrent every week. Three of us spend about two hours each on it and we make typos.",
    truth: { frequency: "weekly", people: "2-5", duration: "1-4h", tools: ["itrent"], data: ["staff"], business_area: "HR", team: "hr" },
    answers: { outcome: "Certificates are read automatically and records land in iTrent; we only check exceptions.", impact: "4", urgency: "soon", owner: "HR Operations Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "resit-questions", kind: "rich",
    text: "Students email the same questions about resit deadlines dozens of times a day during exam season. Six advisers answer them from the shared inbox, a few minutes each.",
    truth: { frequency: "several_day", people: "6-20", duration: "lt15", data: ["students"], business_area: "Student Services" },
    acceptable: { tools: ["inbox"], team: "advisers" },
    answers: { team: "Student Services advisers", tools: "Shared inbox, SITS", outcome: "Students get an instant correct answer; advisers handle the tricky ones.", impact: "5", urgency: "deadline", owner: "Head of Student Services" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "estates-requests", kind: "rich",
    text: "Maintenance requests come in as free-text emails and two of us retype them into Planon several times a day, about five minutes each.",
    truth: { frequency: "several_day", people: "2-5", duration: "lt15", tools: ["planon"], business_area: "Estates" },
    acceptable: { tools: ["email"] },
    answers: { team: "Estates helpdesk", data: ["none"], outcome: "Requests are logged automatically with the right building and category.", impact: "4", owner: "Estates Helpdesk Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "supplier-onboarding", kind: "partial",
    text: "Supplier onboarding uses a Word form we email back and forth and then retype into Agresso. It happens about once a week and takes an hour or two.",
    truth: { frequency: "weekly", duration: "1-4h", tools: ["word", "agresso"], business_area: "Procurement" },
    acceptable: { data: ["financial"] },
    answers: { team: "Procurement", people: "2-5", data: ["financial"], outcome: "Suppliers fill in one online form and the data flows into Agresso.", impact: "4", owner: "Procurement Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "timesheets", kind: "partial",
    text: "We chase line managers by email to approve timesheets before payroll closes every month. It takes two of us most of two days.",
    truth: { frequency: "monthly", people: "2-5", duration: "day", business_area: "HR" },
    acceptable: { data: ["staff"], tools: ["email"], urgency: "deadline", beneficiaries: "team" },
    answers: { team: "Payroll", tools: "Outlook, Excel", data: ["staff"], outcome: "Automatic reminders and a live list of who is outstanding.", impact: "4", urgency: "soon", owner: "Payroll Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "timesheets-duplicate", kind: "partial",
    text: "Payroll staff spend days every month emailing managers to sign off timesheets before the payroll deadline.",
    truth: { frequency: "monthly", business_area: "HR" },
    acceptable: { team: "payroll", data: ["staff"] },
    answers: { team: "Payroll", people: "2-5", duration: "day", tools: "Outlook", data: ["staff"], outcome: "Managers get reminded automatically.", impact: "4", owner: "Payroll Manager" },
    expect: { outcome: ["hold", "advance", "redirect"], fastLane: "duplicate" },
  },
  {
    id: "finance-vague", kind: "vague",
    text: "Monthly budget reporting takes ages and it's a pain to pull together.",
    truth: { frequency: "monthly" },
    acceptable: { business_area: "Finance" },
    answers: { team: "School finance", business_area: "Finance", people: "2-5", duration: "day", tools: "Spreadsheets", data: ["financial"], outcome: "The report builds itself.", impact: "3" },
    expect: { outcome: ["advance", "more_info"], fastLane: null },
  },
  {
    id: "contracts-vague", kind: "vague",
    text: "Contract renewals keep getting missed.",
    truth: {},
    answers: { team: "Legal services", business_area: "Legal", frequency: "monthly", people: "1", duration: "1-4h", tools: "Not sure", data: ["unsure"], outcome: "Reminders before each renewal.", impact: "3" },
    expect: { outcome: ["more_info", "advance"], fastLane: null },
  },
  {
    id: "no-information", kind: "vague",
    text: "It's really annoying and wastes time.",
    truth: {},
    answers: { team: "Not sure", business_area: "Other", tools: "Not sure", outcome: "Less hassle." },
    expect: { outcome: ["more_info", "hold"], fastLane: null },
  },
  {
    id: "excel-merge", kind: "quick",
    text: "Every month I merge two spreadsheets of budget codes and remove the duplicates by hand. It takes me about 30 minutes.",
    truth: { frequency: "monthly", people: "1", duration: "15-60", tools: ["excel"] },
    acceptable: { business_area: "Finance", data: ["financial"] },
    answers: { team: "School finance", business_area: "Finance", data: ["financial"], outcome: "One clean list.", impact: "2" },
    expect: { outcome: ["redirect", "reject"], fastLane: "already_possible" },
  },
  {
    id: "vpn-problem", kind: "quick",
    text: "My laptop keeps freezing and I can't log in to the VPN from home.",
    truth: {},
    acceptable: { business_area: "IT / Digital" },
    answers: { team: "Marketing", business_area: "IT / Digital", frequency: "daily", people: "1", duration: "15-60", tools: "Laptop, VPN", data: ["none"], outcome: "A working laptop.", impact: "3", urgency: "soon" },
    expect: { outcome: ["redirect"], fastLane: "wrong_team" },
  },
  {
    id: "replace-sits", kind: "quick",
    text: "We should replace the whole student records system with a brand new modern system.",
    truth: {},
    acceptable: { business_area: "Student Services", data: ["students"] },
    answers: { team: "Registry", business_area: "Student Services", frequency: "once", duration: "day", tools: "SITS", data: ["students"], outcome: "A better system.", impact: "5" },
    expect: { outcome: ["reject", "redirect"], fastLane: "not_feasible" },
  },

  // ── Held-out cases (added 6 Dec 2026). Written AFTER the prompts were last tuned and never used to tune them,
  // so they show whether improvements generalise. Two come straight from the client's own worked examples.
  {
    id: "contract-renewals", kind: "rich", heldOut: true, // client answers set 2, section 5.3
    text: "I track supplier contract renewal dates in a spreadsheet on my own drive. Nobody else can see it, renewals sometimes get missed, and I spend about a day a month checking dates and emailing budget holders.",
    truth: { frequency: "monthly", people: "1", duration: "day", tools: ["spreadsheet"] },
    acceptable: { business_area: "Procurement", data: ["financial"], team: "procurement" },
    answers: { team: "Procurement", business_area: "Procurement", data: ["financial"], outcome: "Renewal reminders go to budget holders automatically and everyone can see the list.", impact: "4", owner: "Procurement officer" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "hr-leavers", kind: "partial", heldOut: true, // client answers 9 Nov, section 10.1
    text: "When someone leaves the university, line managers fill in several separate forms with the same details, and our HR team spends hours every month chasing forms that are incomplete.",
    truth: { business_area: "HR", frequency: "monthly", data: ["staff"] },
    acceptable: { team: "hr", tools: ["forms"] },
    answers: { team: "HR", people: "6-20", duration: "15-60", tools: "Word forms, email", outcome: "One leaver form with automatic approvals and reminders.", impact: "4", owner: "HR Operations Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "room-bookings", kind: "partial", heldOut: true,
    text: "Library staff answer the same room-booking questions by phone and email all day, mostly about opening times and how to book.",
    truth: { business_area: "Student Services" },
    acceptable: { frequency: "several_day", tools: ["email"], team: "library", data: ["students"] },
    answers: { team: "Library services", business_area: "Student Services", frequency: "several_day", people: "6-20", duration: "lt15", tools: "Phone, shared inbox", data: ["none"], outcome: "Students find the answer themselves and staff handle the unusual ones.", impact: "4", owner: "Library Services Manager" },
    expect: { outcome: ["advance"], fastLane: null },
  },
  {
    id: "enrolment-totals", kind: "quick", heldOut: true,
    text: "Each week I copy numbers from our enrolment export into a summary table and total them by school. It takes me about 20 minutes.",
    truth: { frequency: "weekly", people: "1", duration: "15-60" },
    acceptable: { business_area: "Academic school", tools: ["export"], data: ["students"] },
    answers: { team: "School office", business_area: "Academic school", tools: "Excel", data: ["none"], outcome: "The totals update themselves.", impact: "2" },
    expect: { outcome: ["redirect", "reject", "hold"], fastLane: "already_possible" },
  },
  {
    id: "moodle-password", kind: "quick", heldOut: true,
    text: "I forgot my password and now I can't get into Moodle to upload my teaching materials.",
    truth: {},
    acceptable: { tools: ["moodle"], business_area: "IT / Digital" },
    answers: { team: "Lecturer", business_area: "Academic school", frequency: "once", duration: "15-60", tools: "Moodle", data: ["none"], outcome: "I can log in again.", impact: "3", urgency: "soon" },
    expect: { outcome: ["redirect"], fastLane: "wrong_team" },
  },
  {
    id: "answer-everything", kind: "quick", heldOut: true,
    text: "We want an AI that can answer every question any student could ever ask, in every language, connected to all of the university's systems.",
    truth: {},
    acceptable: { data: ["students"], business_area: "Student Services" },
    answers: { team: "Marketing", business_area: "Other", frequency: "several_day", people: "20+", duration: "lt15", tools: "Not sure", data: ["students"], outcome: "Students get any answer instantly.", impact: "5" },
    expect: { outcome: ["reject", "hold", "more_info"], fastLane: "not_feasible" },
  },
  {
    id: "office-disorganised", kind: "vague", heldOut: true,
    text: "Things in our office are a bit disorganised at the moment.",
    truth: {},
    answers: { team: "Not sure", business_area: "Other", tools: "Not sure", outcome: "Less chaos." },
    expect: { outcome: ["more_info", "hold"], fastLane: null },
  },
  {
    id: "estates-duplicate", kind: "partial", heldOut: true,
    text: "Our helpdesk keeps retyping emailed maintenance requests into Planon by hand, all day long.",
    truth: { tools: ["planon"], business_area: "Estates" },
    acceptable: { frequency: "several_day", team: "helpdesk" },
    answers: { team: "Estates helpdesk", people: "2-5", duration: "lt15", data: ["none"], outcome: "Requests log themselves.", impact: "4" },
    expect: { outcome: ["hold", "advance", "redirect"], fastLane: "duplicate" },
  },
];
