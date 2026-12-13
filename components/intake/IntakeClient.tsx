"use client";

import dynamic from "next/dynamic";

// Client-only: the canvas restores drafts from sessionStorage on first render.
const Canvas = dynamic(() => import("./Canvas"), { ssr: false, loading: () => <div className="flex-1" /> });
export default Canvas;
