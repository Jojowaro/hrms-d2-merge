"use client";

import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { PageSkeleton } from "@/components/hrms/Skeleton";

function DarkSkeletonBlock({ className = "" }: { className?: string }) {
  const rounding = /(^|\s)rounded(-|\s|$)/.test(className) ? "" : "rounded-md";
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse bg-white/10 motion-reduce:animate-none ${rounding} ${className}`}
    />
  );
}

function LandingPageSkeleton() {
  const { language } = useLanguage();

  return (
    <main
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-[#07111F] font-sans text-slate-100"
    >
      <span className="sr-only">
        {language === "id" ? "Memuat halaman utama…" : "Loading landing page…"}
      </span>

      <header
        aria-hidden="true"
        className="sticky top-0 z-50 flex w-full items-center justify-between gap-4 border-b border-white/10 bg-[#0f2038]/90 px-4 py-3.5 backdrop-blur-md sm:px-6 lg:px-12"
      >
        <div className="flex min-w-0 items-center gap-3">
          <DarkSkeletonBlock className="h-10 w-10 shrink-0 rounded-xl" />
          <DarkSkeletonBlock className="h-4 w-48 sm:w-56" />
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <DarkSkeletonBlock className="h-8 w-16 rounded-full" />
          <div className="hidden space-y-1.5 sm:block">
            <DarkSkeletonBlock className="ml-auto h-3.5 w-32" />
            <DarkSkeletonBlock className="ml-auto h-2.5 w-14" />
          </div>
          <DarkSkeletonBlock className="h-9 w-24 rounded-xl" />
        </div>
      </header>

      <section
        aria-hidden="true"
        className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6 sm:py-12 lg:px-12"
      >
        <div className="w-full max-w-6xl">
          <div className="mb-10 flex flex-col items-center sm:items-start">
            <DarkSkeletonBlock className="mb-3 h-6 w-44 rounded-full bg-blue-500/20" />
            <DarkSkeletonBlock className="h-9 w-72 sm:h-10 sm:w-96" />
            <DarkSkeletonBlock className="mt-3 h-4 w-full max-w-xl" />
            <DarkSkeletonBlock className="mt-2 h-4 w-2/3 max-w-md" />
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] p-6 shadow-xl"
              >
                <div>
                  <div className="mb-4 flex items-center justify-between">
                    <DarkSkeletonBlock className="h-12 w-12 rounded-xl" />
                    <DarkSkeletonBlock className="h-6 w-24 rounded-lg" />
                  </div>
                  <DarkSkeletonBlock className="h-5 w-4/5" />
                  <DarkSkeletonBlock className="mt-3 h-3 w-full" />
                  <DarkSkeletonBlock className="mt-2 h-3 w-5/6" />
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
                  <DarkSkeletonBlock className="h-3.5 w-28" />
                  <DarkSkeletonBlock className="h-8 w-8 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

// Route-level loading for every server-rendered page without its own loading
// file. Root landing page ("/") renders the dark 6-card landing skeleton so
// post-login transitions match LandingPage; other pages keep PageSkeleton.
export default function GlobalLoading() {
  const pathname = usePathname();
  if (pathname === "/" || pathname === "/login") {
    return <LandingPageSkeleton />;
  }
  return <PageSkeleton withTopBar />;
}
