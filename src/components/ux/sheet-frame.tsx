"use client";

import React from "react";
import { X } from "lucide-react";
import { Drawer } from "vaul";

/** Shared vaul bottom-sheet chrome (scrim, handle, title row) matching the Figma sheets. */
export function SheetFrame({
  open,
  onOpenChange,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-scrim transition-opacity duration-200" />
        <Drawer.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] max-w-lg overflow-y-auto rounded-t-[24px] border-x border-t border-line bg-surface px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] outline-none"
        >
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line-strong" />
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Drawer.Title className="text-xl font-extrabold tracking-[-0.02em] text-ink">
                {title}
              </Drawer.Title>
              {subtitle && (
                <p className="mt-1 text-[13px] leading-relaxed text-ink-secondary">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={() => onOpenChange(false)}
              className="pressable inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-muted text-ink-secondary hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function CourseChip({
  label,
  color,
}: {
  label: string;
  color: { bg: string; ink: string; dot: string };
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: color.bg, color: color.ink }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: color.dot }}
      />
      {label}
    </span>
  );
}
