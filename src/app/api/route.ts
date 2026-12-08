import { NextResponse } from "next/server";

// Public build marker: used to confirm that a deploy reached production.
export async function GET() {
  return NextResponse.json({
    message: "RivoPay API",
    build: "producer-balance-2",
  });
}
