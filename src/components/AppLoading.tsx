import { Skeleton, StatGridSkeleton, TableSkeleton } from "@/components/Skeleton";

/**
 * Shown instantly (via Next.js loading.tsx) while the server prepares a page, so
 * the screen is never blank: a faint copy of the app frame with pulsing blocks.
 */
export default function AppLoading() {
  return (
    <div className="min-h-screen flex">
      <aside className="hidden md:flex w-60 flex-col bg-ink-950 shrink-0 p-4 gap-3">
        <div className="flex items-center gap-3 pb-4 border-b border-white/10">
          <div className="w-9 h-9 rounded-lg bg-white/10 animate-pulse" />
          <div className="h-4 w-28 rounded bg-white/10 animate-pulse" />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-9 rounded-lg bg-white/5 animate-pulse" />
        ))}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="border-b border-ink-100 bg-white" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
          <div className="h-14 md:h-16 flex items-center gap-3 px-4 md:px-6">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-4 w-36" />
          </div>
        </header>
        <main className="flex-1 p-3 sm:p-4 md:p-6 max-w-7xl w-full mx-auto app-main">
          <Skeleton className="h-7 w-52 mb-2" />
          <Skeleton className="h-4 w-72 mb-6" />
          <StatGridSkeleton />
          <TableSkeleton rows={6} cols={4} />
        </main>
      </div>

      <div
        className="md:hidden fixed bottom-0 inset-x-0 bg-white border-t border-ink-100 flex items-center justify-around px-4"
        style={{ height: "calc(4rem + env(safe-area-inset-bottom, 0px))", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <Skeleton className="h-6 w-6 rounded-full" />
            <Skeleton className="h-2 w-10" />
          </div>
        ))}
      </div>
    </div>
  );
}
