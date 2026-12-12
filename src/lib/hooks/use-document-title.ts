"use client";

import { useEffect } from "react";

/** Temporarily overrides document.title (e.g. a live focus countdown), restoring it on unmount. */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
