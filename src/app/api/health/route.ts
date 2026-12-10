import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "lapang",
    storageMode: "local-first",
    timestamp: new Date().toISOString(),
  });
}
