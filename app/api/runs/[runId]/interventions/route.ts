import { NextResponse } from "next/server";
import { addIntervention } from "@/lib/runStore";

type Params = {
  params: Promise<{ runId: string }>;
};

export async function POST(request: Request, { params }: Params) {
  const { runId } = await params;
  const body = (await request.json().catch(() => null)) as { constraint?: string } | null;
  const constraint = body?.constraint?.trim() || "避开 C3 区";
  const run = addIntervention(runId, constraint);

  if (!run) {
    return NextResponse.json({ error: "run not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, snapshot: run });
}
