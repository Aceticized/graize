export default function AppLoading() {
  return (
    <div className="animate-pulse" aria-label="Loading" role="status">
      <div className="h-3 w-24 rounded-full bg-line" />
      <div className="mt-4 h-10 w-2/3 rounded-2xl bg-line sm:h-12" />
      <div className="mt-3 h-4 w-1/2 rounded-full bg-line/80" />
      <div className="mt-8 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="h-64 rounded-[28px] bg-line/80" />
        <div className="h-64 rounded-[28px] bg-line/70" />
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="h-44 rounded-[28px] bg-line/70" />
        <div className="h-44 rounded-[28px] bg-line/70" />
        <div className="hidden h-44 rounded-[28px] bg-line/70 xl:block" />
      </div>
      <span className="sr-only">Loading your page…</span>
    </div>
  );
}
