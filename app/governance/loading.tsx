export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 animate-pulse px-5 py-10">
      <div className="h-4 w-24 rounded bg-line/70" />
      <div className="mt-4 h-10 w-96 max-w-full rounded-xl bg-line/70" />
      <div className="mt-8 grid gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-2xl bg-line/40" />)}
      </div>
      <div className="mt-8 space-y-3">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-16 rounded-2xl bg-line/30" />)}
      </div>
    </main>
  );
}
