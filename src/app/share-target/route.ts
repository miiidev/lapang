import { NextResponse } from "next/server";

/**
 * Fallback for the PWA share target when the service worker is not yet in control.
 * The shared body is deliberately never read: briefs are never received or stored by
 * the server. The user is sent to /start to pick the file from their device instead.
 */
export function POST(request: Request) {
  return NextResponse.redirect(
    new URL("/start?shared=unavailable", request.url),
    303,
  );
}
