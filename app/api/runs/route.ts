import { NextResponse } from "next/server";
import { createRun } from "@/lib/runStore";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { task?: string } | null;
  const task = body?.task?.trim();

  if (!task) {
    return NextResponse.json({ error: "task is required" }, { status: 400 });
  }

  const run = createRun(task);
  return NextResponse.json({ runId: run.runId, snapshot: run });
}
