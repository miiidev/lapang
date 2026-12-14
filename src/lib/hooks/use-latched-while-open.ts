"use client";

import { useState } from "react";

/**
 * Returns `value` while `live` is true. Once `live` turns false, it keeps
 * returning the last live value.
 *
 * Bottom sheets keep their content mounted while they animate closed. If that
 * content comes from data that is cleared or changes when the sheet closes (a
 * selection reset to null, a list recomputed after a save), the sheet swaps
 * content or slides away empty mid-animation, which looks like a skipped close.
 * Latching keeps the last on-screen content until the next open.
 *
 * Values should be referentially stable while unchanged (useMemo or state).
 */
export function useLatchedWhileOpen<T>(value: T, live: boolean): T {
  const [latched, setLatched] = useState(value);
  // Update during render, React's documented pattern for "storing information
  // from previous renders", so the latched value is never a frame behind.
  if (live && !Object.is(latched, value)) setLatched(value);
  return live ? value : latched;
}
