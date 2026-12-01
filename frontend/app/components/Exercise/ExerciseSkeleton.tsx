import React from "react";

export function ExerciseSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Chargement de l’exercice…</span>
      <div aria-hidden="true" className="space-y-3 pb-6 motion-safe:animate-pulse sm:space-y-6 sm:pb-12">
        <div className="flex items-center justify-between gap-4 rounded-xl border border-app-border bg-app-surface p-3 shadow-sm sm:p-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-5 w-3/4 max-w-56 rounded bg-app-border-strong sm:h-7" />
            <div className="flex gap-2">
              <div className="h-4 w-16 rounded bg-app-border" />
              <div className="h-4 w-12 rounded bg-app-border" />
            </div>
          </div>
          <div className="h-8 w-16 shrink-0 rounded-lg bg-app-border sm:h-9 sm:w-24" />
        </div>
        <div className="space-y-5 rounded-xl border border-app-border bg-app-surface p-3 shadow-lg sm:p-6">
          <div className="space-y-2">
            <div className="h-3 w-11/12 max-w-xl rounded bg-app-border-strong" />
            <div className="h-3 w-2/3 max-w-md rounded bg-app-border" />
          </div>
          <div className="space-y-3 rounded-xl border border-app-border p-3 sm:p-4">
            <div className="h-3 w-4/5 max-w-sm rounded bg-app-border-strong" />
            <div className="h-11 max-w-lg rounded-lg border border-app-border bg-app-surface-sunken" />
            <div className="h-9 w-24 rounded-lg bg-app-border" />
          </div>
        </div>
      </div>
    </div>
  );
}
