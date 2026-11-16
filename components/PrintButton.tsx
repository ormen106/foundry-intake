"use client";

export default function PrintButton() {
  return (
    <button onClick={() => window.print()} className="no-print btn btn-secondary">
      Print / save PDF
    </button>
  );
}
