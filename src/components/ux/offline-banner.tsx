"use client";

import { WifiOff } from "lucide-react";
import { useOnline } from "@/lib/hooks/use-online";

/** Calm amber notice (never red): the app keeps working offline, only AI reading waits. */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2.5 rounded-xl border border-urgent-border bg-urgent-bg px-3.5 py-2.5 text-urgent-ink"
    >
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[13px] font-bold">You&apos;re offline</p>
        <p className="text-xs leading-relaxed">
          Everything still works. Changes are saved on this device and sync when
          you&apos;re back.
        </p>
      </div>
    </div>
  );
}
