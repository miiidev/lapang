"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  Clock,
  Cloud,
  HardDrive,
  LayoutGrid,
  ListChecks,
  Plus,
  Settings,
} from "lucide-react";
import { useLapang } from "@/components/providers/lapang-provider";

const NAV_ITEMS = [
  { href: "/", label: "Now", icon: Clock },
  { href: "/week", label: "Week", icon: CalendarDays },
  { href: "/plans", label: "Plans", icon: ListChecks },
  { href: "/timetable", label: "Timetable", icon: LayoutGrid },
] as const;

function LapangLogoMark() {
  return (
    <div
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 flex-col justify-center gap-[3px] rounded-[10px] bg-teal px-2"
    >
      <span className="h-[4px] w-full rounded-full bg-[#9CD3DC]" />
      <span className="h-[4px] w-3.5 rounded-full bg-surface" />
      <span className="h-[4px] w-full rounded-full bg-[#9CD3DC]" />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { session } = useLapang();

  function isRouteActive(href: string) {
    if (href === "/") return pathname === "/" || pathname.startsWith("/focus");
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Desktop / Tablet Flat Left Sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-20 md:flex md:w-60 md:flex-col md:border-r md:border-line md:bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <LapangLogoMark />
            <div>
              <span className="block text-lg font-extrabold tracking-[-0.02em] text-ink">
                Lapang
              </span>
              <span className="block font-mono text-[10px] font-semibold tracking-wider text-ink-subtle uppercase">
                Schedule First
              </span>
            </div>
          </Link>
        </div>

        <div className="px-4 pt-4">
          <Link
            href="/start"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[10px] bg-teal px-4 py-2.5 text-sm font-bold text-white transition-colors duration-150 hover:bg-teal-hover"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            Add brief
          </Link>
        </div>

        <nav className="mt-4 flex flex-1 flex-col gap-1 px-3" aria-label="Main">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[44px] items-center gap-3 rounded-[10px] px-3.5 py-2.5 text-sm transition-colors duration-150 ${
                  active
                    ? "bg-teal-soft font-bold text-teal-dark"
                    : "font-medium text-ink-secondary hover:bg-muted hover:text-ink"
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] ${
                    active ? "text-teal" : "text-ink-subtle"
                  }`}
                />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <Link
            href="/settings"
            className={`flex min-h-[44px] items-center justify-between rounded-[10px] px-3.5 py-2.5 text-sm transition-colors duration-150 ${
              pathname.startsWith("/settings")
                ? "bg-teal-soft font-bold text-teal-dark"
                : "font-medium text-ink-secondary hover:bg-muted hover:text-ink"
            }`}
          >
            <span className="flex items-center gap-3">
              <Settings className="h-[18px] w-[18px] text-ink-subtle" />
              Settings
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                session.mode === "firebase"
                  ? "bg-teal-soft text-teal-dark"
                  : "bg-muted text-ink-secondary"
              }`}
            >
              {session.mode === "firebase" ? (
                <Cloud className="h-3 w-3 text-teal" />
              ) : (
                <HardDrive className="h-3 w-3" />
              )}
              {session.mode === "firebase" ? "Synced" : "Local"}
            </span>
          </Link>
        </div>
      </aside>

      {/* Mobile Top Utility Bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-surface px-4 py-2.5 md:hidden">
        <Link href="/" className="flex items-center gap-2">
          <LapangLogoMark />
          <span className="text-base font-extrabold tracking-[-0.02em] text-ink">
            Lapang
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/start"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] bg-teal px-3 py-1.5 text-xs font-bold text-white transition-colors duration-150 active:bg-teal-hover"
          >
            <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            Add brief
          </Link>
          <Link
            href="/settings"
            aria-label="Settings"
            className={`inline-flex h-[38px] w-[38px] items-center justify-center rounded-[10px] border transition-colors duration-150 ${
              pathname.startsWith("/settings")
                ? "border-teal bg-teal-soft text-teal-dark"
                : "border-line bg-surface text-ink-secondary"
            }`}
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 pb-24 md:pb-10 md:pl-60">
        <div className="mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6 md:pt-8">
          {children}
        </div>
      </main>

      {/* Mobile Flat Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-[10px] py-1.5 transition-colors duration-150 ${
                  active
                    ? "bg-teal-soft font-bold text-teal-dark"
                    : "font-medium text-ink-subtle"
                }`}
              >
                <Icon
                  className={`h-[19px] w-[19px] ${
                    active ? "text-teal" : "text-ink-subtle"
                  }`}
                />
                <span className="text-[11px] leading-none">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
