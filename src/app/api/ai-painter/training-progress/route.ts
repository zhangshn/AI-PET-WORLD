// HTTP adapter for the existing legacy progress response.
import { NextRequest, NextResponse } from "next/server"
import { readCachedTrainingProgressSummary, readCachedTrainingProgressSnapshot } from "@/server/ai-painter-training-progress-legacy"

export const runtime = "nodejs"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get("view") === "summary") {
    return NextResponse.json(await readCachedTrainingProgressSummary())
  }
  const snapshot = await readCachedTrainingProgressSnapshot()
  return NextResponse.json(snapshot)
}
