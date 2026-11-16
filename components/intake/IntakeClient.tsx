"use client";

import dynamic from "next/dynamic";

// Client-only: the intake restores drafts from sessionStorage on first render.
const Intake = dynamic(() => import("./Intake"), { ssr: false, loading: () => <div className="flex-1" /> });
export default Intake;
